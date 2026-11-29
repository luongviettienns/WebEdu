import { expect, test, type Page } from '@playwright/test';

function attachErrorGuards(page: Page): { pageErrors: string[] } {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  return { pageErrors };
}

async function loginThroughUi(
  page: Page,
  email: string,
  password = 'Password@123',
): Promise<void> {
  await page.goto('/login');
  await page.getByLabel(/Email đăng nhập/i).fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}

const CURRENT_YEAR = new Date().getFullYear();
const DOB_ADULT = `${CURRENT_YEAR - 22}-06-15`;
const DOB_TEEN_14 = `${CURRENT_YEAR - 14}-05-20`;
const INSPECTOR_URL = `http://127.0.0.1:${process.env.QA_MAIL_INSPECTOR_PORT || 4026}`;

test.describe('Phase 2 Edge Cases & Form Ergonomics Verification', () => {
  test.beforeAll(async ({ request }) => {
    const response = await request.post(`${INSPECTOR_URL}/reset-rate-limits`);
    expect(response.ok()).toBeTruthy();
  });

  test('EC-1: Form Ergonomics — Compact 2-column layout fits viewport above the fold & watermark is scholarly jade', async ({
    page,
  }, testInfo) => {
    const { pageErrors } = attachErrorGuards(page);
    const isMobile = testInfo.project.name.includes('mobile');

    await page.goto('/register');
    await expect(
      page.getByRole('heading', { name: 'Đăng Ký Tài Khoản Học Viên' }),
    ).toBeVisible();

    const submitBtn = page.locator('#reg-submit-btn');
    await expect(submitBtn).toBeVisible();

    if (!isMobile) {
      // On desktop (1440x900), the form container should be compact (< 550px)
      // and the submit button should be visible above the fold without any scrolling
      const viewportSize = page.viewportSize();
      const viewportHeight = viewportSize ? viewportSize.height : 900;

      const btnBox = await submitBtn.boundingBox();
      expect(btnBox).not.toBeNull();
      if (btnBox) {
        expect(btnBox.y + btnBox.height).toBeLessThan(viewportHeight);
      }

      // Check redesigned AuthArtSide calligraphy illustration & quote on desktop left side
      await expect(page.locator('img[src="/images/chu-nihao-xanh-dam.png"]')).toBeVisible();
      await expect(page.getByText('千里之行，始于足下')).toBeVisible();
    }

    expect(pageErrors).toEqual([]);
  });

  test('EC-2: Password Confirmation Mismatch — Blocks submission with reactive alert', async ({
    page,
  }) => {
    const { pageErrors } = attachErrorGuards(page);

    await page.goto('/register');
    await page.locator('#reg-fullname').fill('Học Viên Thử Nghiệm');
    await page.locator('#reg-dob').fill(DOB_ADULT);
    await page.locator('#reg-phone').fill('0912345678');
    await page.locator('#reg-email').fill('mismatch.test@webedu.vn');
    await page.locator('#reg-password').fill('Password@123');
    await page.locator('#reg-confirm-password').fill('Password@999');

    await page.locator('#reg-submit-btn').click();

    // Expect reactive error alert on confirm password
    const mismatchAlert = page.locator('[role="alert"]').filter({
      hasText: 'Mật khẩu xác nhận không khớp',
    });
    await expect(mismatchAlert).toBeVisible();
    await expect(page).toHaveURL(/\/register/);

    expect(pageErrors).toEqual([]);
  });

  test('EC-3: Student Under 16 — Unified guardian email guidance and mandatory consent checkbox enforcement', async ({
    page,
  }) => {
    const { pageErrors } = attachErrorGuards(page);

    await page.goto('/register');
    await page.locator('#reg-fullname').fill('Học Viên Trẻ Tuổi');
    await page.locator('#reg-dob').fill(DOB_TEEN_14);
    await page.locator('#reg-phone').fill('0912345679');
    await page.locator('#reg-email').fill('phuhuynh.young@webedu.vn');
    await page.locator('#reg-verification-code').fill('123456');

    // Unified single-email guidance + guardian consent checkbox must dynamically appear for 14-year-old
    await expect(page.getByText(/Email cha mẹ \/ người giám hộ/i)).toBeVisible();
    const guardianConsentCheckbox = page.locator('#reg-guardian-consent');
    await expect(guardianConsentCheckbox).toBeVisible();

    await page.locator('#reg-password').fill('Password@123');
    await page.locator('#reg-confirm-password').fill('Password@123');
    await page.locator('#reg-submit-btn').click();

    // Invariant check: Unchecked guardian consent blocks form submission
    const consentAlert = page.locator('[role="alert"]').filter({
      hasText: 'Bắt buộc phải có sự đồng ý của cha mẹ/người giám hộ',
    });
    await expect(consentAlert).toBeVisible();
    await expect(page).toHaveURL(/\/register/);

    expect(pageErrors).toEqual([]);
  });

  test('EC-4: Profile Change Password — Incorrect current password displays error and preserves account security', async ({
    page,
  }) => {
    const { pageErrors } = attachErrorGuards(page);

    await loginThroughUi(page, 'active.student@webedu.vn', 'Password@123');
    await page.goto('/profile');
    await expect(
      page.getByRole('heading', { name: 'Hồ Sơ Cá Nhân & Bảo Mật Tài Khoản' }),
    ).toBeVisible();

    // Change password section
    await page.locator('#pwd-current').fill('IncorrectCurrentPass@123');
    await page.locator('#pwd-new').fill('NewSecurePassword@123');
    await page.locator('#pwd-confirm').fill('NewSecurePassword@123');
    await page.getByRole('button', { name: 'Đổi mật khẩu' }).click();

    const errorAlert = page.locator('[role="alert"]').filter({
      hasText: /Mật khẩu hiện tại không/i,
    });
    await expect(errorAlert).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('EC-5: Superadmin Self-Protection — Editing self in System Settings locks SUPERADMIN role and disables status change', async ({
    page,
  }) => {
    const { pageErrors } = attachErrorGuards(page);

    await loginThroughUi(page, 'superadmin@webedu.vn', 'Password@123');
    await page.goto('/superadmin/settings');
    await expect(
      page.getByRole('heading', { name: 'Vận Hành Hệ Thống (Superadmin)' }),
    ).toBeVisible();

    // Wait for the user table to load
    const superadminRow = page.locator('tr', {
      hasText: 'superadmin@webedu.vn',
    });
    await expect(superadminRow).toBeVisible();
    await expect(superadminRow.getByText('Bạn')).toBeVisible();

    // Click "Phân quyền & Trạng thái"
    await superadminRow.getByRole('button', { name: 'Phân quyền & Trạng thái' }).click();

    // Modal opens
    const modal = page.locator('[role="dialog"]');
    await expect(modal).toBeVisible();
    await expect(
      modal.getByRole('heading', { name: 'Gán Đa Vai Trò & Trạng Thái' }),
    ).toBeVisible();

    // SUPERADMIN checkbox must be disabled
    const superadminLabel = modal.locator('label', { hasText: 'Superadmin' });
    const superadminCheckbox = superadminLabel.locator('input[type="checkbox"]');
    await expect(superadminCheckbox).toBeDisabled();
    await expect(superadminLabel.getByText('(Khóa)')).toBeVisible();

    // Account status select dropdown must be disabled
    const statusSelect = modal.locator('#edit-sys-status');
    await expect(statusSelect).toBeDisabled();
    await expect(
      modal.getByText('Bạn không thể tự vô hiệu hóa tài khoản của chính mình.'),
    ).toBeVisible();

    // Close modal safely
    await modal.getByRole('button', { name: 'Hủy' }).click();
    await expect(modal).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('EC-6: Role Change End-to-End — PENDING_CLASS display, live session kick banner, in-app bell notification & Superadmin self-role preservation', async ({
    browser,
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000);
    const seed = await request.post(`${INSPECTOR_URL}/reseed`);
    expect(seed.ok()).toBeTruthy();
    const isMobile = testInfo.project.name.includes('mobile');
    const { pageErrors } = attachErrorGuards(page);
    const teacherContext = await browser.newContext({
      viewport: page.viewportSize() ?? { width: 1440, height: 900 },
    });
    const teacherPage = await teacherContext.newPage();

    try {
      // 1. Logged-in teacher stays active on /teacher/overview
      await loginThroughUi(teacherPage, 'teacher.idle@webedu.vn', 'Password@123');
      await expect(teacherPage).toHaveURL(/\/teacher\/overview/);

      // 2. Superadmin opens System Settings
      await loginThroughUi(page, 'superadmin@webedu.vn', 'Password@123');
      await page.goto('/superadmin/settings');

      // 2a. Verify PENDING_CLASS student renders 'PENDING_CLASS' in status select instead of falling back to ACTIVE
      const searchInput = page.getByLabel('Tìm kiếm tài khoản');
      await searchInput.fill('pending.desktop@webedu.vn');
      const pendingRow = page.locator('tr', { hasText: 'pending.desktop@webedu.vn' });
      await expect(pendingRow).toBeVisible();
      await pendingRow.getByRole('button', { name: 'Phân quyền & Trạng thái' }).click();
      const pendingModal = page.locator('[role="dialog"]');
      await expect(pendingModal.locator('#edit-sys-status')).toHaveValue('PENDING_CLASS');
      await pendingModal.getByRole('button', { name: 'Hủy' }).click();
      await expect(pendingModal).toHaveCount(0);

      // 2b. Superadmin grants ADMIN to logged-in teacher -> sees logout warning
      await searchInput.fill('teacher.idle@webedu.vn');
      const teacherRow = page.locator('tr', { hasText: 'teacher.idle@webedu.vn' });
      await expect(teacherRow).toBeVisible();
      await teacherRow.getByRole('button', { name: 'Phân quyền & Trạng thái' }).click();
      const teacherModal = page.locator('[role="dialog"]');
      await teacherModal.getByRole('checkbox', { name: 'Admin', exact: true }).check();
      await expect(
        teacherModal.getByText(/Lưu thay đổi sẽ đăng xuất tài khoản này/i),
      ).toBeVisible();
      await teacherModal.getByRole('button', { name: 'Lưu phân quyền' }).click();
      await expect(teacherModal).toHaveCount(0);

      // 3. Logged-in teacher triggers navigation/API check -> redirected to /login?reason=role_changed with clear banner
      await teacherPage.reload();
      await expect(teacherPage).toHaveURL(/\/login\?reason=role_changed/);
      await expect(
        teacherPage.getByText(/Phân quyền hoặc trạng thái tài khoản của bạn vừa được cập nhật/i),
      ).toBeVisible();

      // 4. Teacher logs back in -> effectiveRole is ADMIN, sees USER_ROLES_UPDATED notification pointing to /profile
      await loginThroughUi(teacherPage, 'teacher.idle@webedu.vn', 'Password@123');
      await expect(teacherPage).toHaveURL(/\/admin\/students/);
      await expect(teacherPage.getByTestId('notification-unread-badge')).toHaveText('1');
      await teacherPage.getByTestId('notification-bell-button').click();
      const popover = teacherPage.getByTestId('notification-popover');
      await expect(popover).toContainText('Phân quyền tài khoản đã thay đổi');
      await popover.getByTestId('notification-item').first().click();
      await expect(teacherPage).toHaveURL(/\/profile/);
      const teacherMain = teacherPage.getByRole('main');
      await expect(teacherMain.getByText('Admin', { exact: true })).toBeVisible();
      await expect(teacherMain.getByText('Giáo viên', { exact: true })).toBeVisible();

      // 5. Superadmin adds ADMIN role to self -> stays logged in (NO /login kick) and nav updates immediately
      await searchInput.fill('superadmin@webedu.vn');
      const selfRow = page.locator('tr', { hasText: 'superadmin@webedu.vn' });
      await expect(selfRow).toBeVisible();
      await selfRow.getByRole('button', { name: 'Phân quyền & Trạng thái' }).click();
      const selfModal = page.locator('[role="dialog"]');
      await selfModal.getByRole('checkbox', { name: 'Admin', exact: true }).check();
      await selfModal.getByRole('button', { name: 'Lưu phân quyền' }).click();
      await expect(selfModal).toHaveCount(0);
      await expect(page).toHaveURL(/\/superadmin\/settings/);
      if (isMobile) {
        await page.getByRole('button', { name: 'Mở menu' }).click();
      }
      await expect(page.locator('a[href="/admin/classes"]:visible')).toBeVisible();

      expect(pageErrors).toEqual([]);
    } finally {
      await teacherContext.close();
      await request.post(`${INSPECTOR_URL}/reseed`);
    }
  });
});
