import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import {
  ClassStatus,
  CourseLevel,
  EnrollmentStatus,
  Role,
  UserStatus,
} from '@prisma/client';
import { formatIsoDateUtc, resolveVnToday } from '../src/common/utils/timezone.util.js';
import {
  createRealE2eAppHarness,
  extractAuthCookie,
  type RealE2eAppHarness,
} from './helpers/e2e-app-harness.js';

describe('Phase 3 E2E — HSK Courses Catalog, Class Lifecycle, Enrollments, BOLA & Concurrency (Real PostgreSQL 16)', () => {
  let harness: RealE2eAppHarness;

  beforeAll(async () => {
    harness = await createRealE2eAppHarness();
  });

  afterAll(async () => {
    if (harness) {
      await harness.stop();
    }
  });

  beforeEach(async () => {
    await harness.resetState();
  });

  async function seedActors() {
    const server = harness.app.getHttpServer();
    const passwordHash = await bcrypt.hash('Password123', 10);

    const pureSuperadmin = await harness.prisma.user.create({
      data: {
        email: 'p3.sa@webedu.vn',
        phone: '0930000001',
        fullName: 'Pure Superadmin P3',
        passwordHash,
        roles: [Role.SUPERADMIN],
        status: UserStatus.ACTIVE,
      },
    });

    const admin = await harness.prisma.user.create({
      data: {
        email: 'p3.admin@webedu.vn',
        phone: '0930000002',
        fullName: 'Academic Admin P3',
        passwordHash,
        roles: [Role.ADMIN],
        status: UserStatus.ACTIVE,
      },
    });

    const teacher1 = await harness.prisma.user.create({
      data: {
        email: 'p3.teacher1@webedu.vn',
        phone: '0930000003',
        fullName: 'Lý Lão Sư (Teacher 1)',
        passwordHash,
        roles: [Role.TEACHER],
        status: UserStatus.ACTIVE,
        teacherProfile: { create: { activeClassesCount: 0 } },
      },
    });

    const teacher2 = await harness.prisma.user.create({
      data: {
        email: 'p3.teacher2@webedu.vn',
        phone: '0930000004',
        fullName: 'Trương Lão Sư (Teacher 2)',
        passwordHash,
        roles: [Role.TEACHER],
        status: UserStatus.ACTIVE,
        teacherProfile: { create: { activeClassesCount: 0 } },
      },
    });

    const student1 = await harness.prisma.user.create({
      data: {
        email: 'p3.student1@webedu.vn',
        phone: '0930000005',
        fullName: 'Nguyễn Minh An (Student 1)',
        passwordHash,
        roles: [Role.STUDENT],
        status: UserStatus.PENDING_CLASS,
        studentProfile: {
          create: {
            dateOfBirth: new Date('2004-03-15T00:00:00.000Z'),
          },
        },
      },
    });

    const student2 = await harness.prisma.user.create({
      data: {
        email: 'p3.student2@webedu.vn',
        phone: '0930000006',
        fullName: 'Trần Thu Hà (Student 2)',
        passwordHash,
        roles: [Role.STUDENT],
        status: UserStatus.PENDING_CLASS,
        studentProfile: {
          create: {
            dateOfBirth: new Date('2005-07-20T00:00:00.000Z'),
          },
        },
      },
    });

    const student3 = await harness.prisma.user.create({
      data: {
        email: 'p3.student3@webedu.vn',
        phone: '0930000007',
        fullName: 'Lê Hoàng Nam (Student 3)',
        passwordHash,
        roles: [Role.STUDENT],
        status: UserStatus.PENDING_CLASS,
        studentProfile: {
          create: {
            dateOfBirth: new Date('2003-11-05T00:00:00.000Z'),
          },
        },
      },
    });

    const loginAs = async (email: string): Promise<string> => {
      const res = await request(server)
        .post('/api/v1/auth/login')
        .send({ email, password: 'Password123' })
        .expect(200);
      return extractAuthCookie(res).jwtToken;
    };

    const [
      saToken,
      adminToken,
      teacher1Token,
      teacher2Token,
      student1Token,
    ] = await Promise.all([
      loginAs(pureSuperadmin.email),
      loginAs(admin.email),
      loginAs(teacher1.email),
      loginAs(teacher2.email),
      loginAs(student1.email),
    ]);

    return {
      server,
      pureSuperadmin,
      admin,
      teacher1,
      teacher2,
      student1,
      student2,
      student3,
      saToken,
      adminToken,
      teacher1Token,
      teacher2Token,
      student1Token,
    };
  }

  it('Scenario 1: HSK Courses Catalog (GET/POST/PATCH /api/v1/courses), RBAC isolation, duplicate code 409, and canonical HSK level sorting', async () => {
    const { server, saToken, adminToken, teacher1Token, student1Token } =
      await seedActors();

    // Pure SUPERADMIN and STUDENT receive 403 Forbidden on GET and POST /api/v1/courses
    for (const token of [saToken, student1Token]) {
      await request(server)
        .get('/api/v1/courses')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);

      await request(server)
        .post('/api/v1/courses')
        .set('Authorization', `Bearer ${token}`)
        .send({
          code: 'HSK1',
          name: 'Tiếng Trung HSK 1',
          level: CourseLevel.HSK1,
          defaultSessions: 24,
        })
        .expect(403);
    }

    // TEACHER receives 200 OK on GET /api/v1/courses and 403 Forbidden on POST /api/v1/courses
    await request(server)
      .get('/api/v1/courses')
      .set('Authorization', `Bearer ${teacher1Token}`)
      .expect(200);

    await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${teacher1Token}`)
      .send({
        code: 'HSK1',
        name: 'Tiếng Trung HSK 1',
        level: CourseLevel.HSK1,
        defaultSessions: 24,
      })
      .expect(403);

    // ADMIN creates GT-CB, HSK2, HSK1 (out of order) + an archived course HSK3-OLD
    const gtCbRes = await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'gt-cb',
        name: 'Giao Tiếp Cơ Bản Tiếng Trung',
        level: CourseLevel.BASIC_COMMUNICATION,
        defaultSessions: 18,
      })
      .expect(201);
    expect(gtCbRes.body.code).toBe('GT-CB');
    expect(gtCbRes.body.defaultSessions).toBe(18);

    const hsk2Res = await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK2',
        name: 'Tiếng Trung HSK 2 — 汉语水平考试二级',
        level: CourseLevel.HSK2,
        defaultSessions: 30,
      })
      .expect(201);

    const hsk1Res = await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1',
        name: 'Tiếng Trung HSK 1 — 汉语水平考试一级',
        level: CourseLevel.HSK1,
        defaultSessions: 24,
      })
      .expect(201);

    const hsk3OldRes = await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK3-OLD',
        name: 'HSK 3 Giáo Trình Cũ',
        level: CourseLevel.HSK3,
        defaultSessions: 32,
      })
      .expect(201);

    // Duplicate course code returns 409 Conflict
    await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'hsk1',
        name: 'Duplicate HSK 1',
        level: CourseLevel.HSK1,
        defaultSessions: 24,
      })
      .expect(409);

    // ADMIN updates defaultSessions on GT-CB and deactivates HSK3-OLD via PATCH /api/v1/courses/:id
    const updatedGtCb = await request(server)
      .patch(`/api/v1/courses/${gtCbRes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ defaultSessions: 20 })
      .expect(200);
    expect(updatedGtCb.body.defaultSessions).toBe(20);

    const deactivatedHsk3 = await request(server)
      .patch(`/api/v1/courses/${hsk3OldRes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ defaultSessions: 36, isActive: false })
      .expect(200);
    expect(deactivatedHsk3.body.defaultSessions).toBe(36);
    expect(deactivatedHsk3.body.isActive).toBe(false);

    // GET /api/v1/courses?activeOnly=true hides deactivated courses and sorts HSK1 -> HSK2 -> BASIC_COMMUNICATION
    const activeCatalog = await request(server)
      .get('/api/v1/courses?activeOnly=true')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(activeCatalog.body.total).toBe(3);
    expect(
      activeCatalog.body.items.map((item: { code: string }) => item.code),
    ).toEqual([hsk1Res.body.code, hsk2Res.body.code, gtCbRes.body.code]);
  });

  it('Scenario 2: Class creation, schedule conflict warning, teacher reassignment history & Replaced Teacher BOLA isolation', async () => {
    const {
      server,
      teacher1,
      teacher2,
      saToken,
      adminToken,
      teacher1Token,
      teacher2Token,
    } = await seedActors();

    const hsk1 = await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1',
        name: 'Tiếng Trung HSK 1',
        level: CourseLevel.HSK1,
        defaultSessions: 24,
      })
      .expect(201);

    const hsk2 = await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK2',
        name: 'Tiếng Trung HSK 2',
        level: CourseLevel.HSK2,
        defaultSessions: 30,
      })
      .expect(201);

    // 1. ADMIN creates Class A assigned to Teacher 1 (totalSessions defaults from course defaultSessions = 24)
    const classARes = await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1-K26-01',
        courseId: hsk1.body.id,
        teacherId: teacher1.id,
        scheduleDays: [1, 3, 5],
        scheduleStartTime: '18:00',
        scheduleEndTime: '19:30',
        startDate: '2026-11-02',
        status: ClassStatus.ACTIVE,
      })
      .expect(201);

    expect(classARes.body.totalSessions).toBe(24);
    expect(classARes.body.expectedEndDate).toBe('2026-12-25');
    expect(classARes.body.scheduleConflictWarning).toBeNull();

    const t1ProfileAfterA = await harness.prisma.teacherProfile.findUniqueOrThrow({
      where: { userId: teacher1.id },
    });
    expect(t1ProfileAfterA.activeClassesCount).toBe(1);

    const historyAfterA = await harness.prisma.classTeacherAssignment.findMany({
      where: { classId: classARes.body.id },
    });
    expect(historyAfterA).toHaveLength(1);
    expect(historyAfterA[0]?.teacherId).toBe(teacher1.id);
    expect(historyAfterA[0]?.assignedTo).toBeNull();

    // 2. ADMIN creates Class B with overlapping schedule ([1, 3, 5], 18:30-20:00) for Teacher 1
    const classBRes = await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK2-K26-01',
        courseId: hsk2.body.id,
        teacherId: teacher1.id,
        scheduleDays: [1, 3, 5],
        scheduleStartTime: '18:30',
        scheduleEndTime: '20:00',
        startDate: '2026-11-02',
        status: ClassStatus.ACTIVE,
      })
      .expect(201);

    expect(classBRes.body.scheduleConflictWarning).toContain('HSK1-K26-01');
    await request(server)
      .patch(`/api/v1/classes/${classARes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: '26h1.1' })
      .expect(200)
      .expect(({ body }) => expect(body.code).toBe('26H1.1'));
    await request(server)
      .patch(`/api/v1/classes/${classBRes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: '26H1.1' })
      .expect(409);
    await request(server)
      .patch(`/api/v1/classes/${classBRes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: '26H1/1' })
      .expect(400);

    const t1ProfileAfterB = await harness.prisma.teacherProfile.findUniqueOrThrow({
      where: { userId: teacher1.id },
    });
    expect(t1ProfileAfterB.activeClassesCount).toBe(2);

    // 3a. Attempting to reassign teacher with future effective date returns 400 and leaves teacherId & access unchanged
    await request(server)
      .patch(`/api/v1/classes/${classARes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        teacherId: teacher2.id,
        teacherAssignedFrom: '2099-01-01',
        teacherChangeReason: 'Thử hẹn ngày bàn giao tương lai',
      })
      .expect(400);

    await request(server)
      .get(`/api/v1/classes/${classARes.body.id}`)
      .set('Authorization', `Bearer ${teacher1Token}`)
      .expect(200);

    // 3b. ADMIN reassigns Class A from Teacher 1 to Teacher 2 via PATCH /api/v1/classes/:id
    await request(server)
      .patch(`/api/v1/classes/${classARes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        teacherId: teacher2.id,
        teacherAssignedFrom: '2026-11-09',
        teacherChangeReason: 'Điều chuyển công tác giảng dạy sang cô Trương',
      })
      .expect(200);

    const [t1AfterReassign, t2AfterReassign] = await Promise.all([
      harness.prisma.teacherProfile.findUniqueOrThrow({
        where: { userId: teacher1.id },
      }),
      harness.prisma.teacherProfile.findUniqueOrThrow({
        where: { userId: teacher2.id },
      }),
    ]);
    expect(t1AfterReassign.activeClassesCount).toBe(1);
    expect(t2AfterReassign.activeClassesCount).toBe(1);

    // 4. Replaced Teacher BOLA Check: Teacher 1 calls GET /api/v1/classes/:classAId -> 403 Forbidden
    await request(server)
      .get(`/api/v1/classes/${classARes.body.id}`)
      .set('Authorization', `Bearer ${teacher1Token}`)
      .expect(403);

    // Teacher 2 calls GET /api/v1/classes/:classAId -> 200 OK with accessMode: 'FULL' and 2 teacherHistory records
    const t2ClassADetail = await request(server)
      .get(`/api/v1/classes/${classARes.body.id}`)
      .set('Authorization', `Bearer ${teacher2Token}`)
      .expect(200);

    expect(t2ClassADetail.body.accessMode).toBe('FULL');
    expect(t2ClassADetail.body.teacherHistory).toHaveLength(2);
    const openAssignment = t2ClassADetail.body.teacherHistory.find(
      (h: { teacherId: string; assignedTo: string | null }) =>
        h.teacherId === teacher2.id,
    );
    const closedAssignment = t2ClassADetail.body.teacherHistory.find(
      (h: { teacherId: string; assignedTo: string | null }) =>
        h.teacherId === teacher1.id,
    );
    expect(openAssignment?.assignedTo).toBeNull();
    expect(closedAssignment?.assignedTo).toBe('2026-11-09');

    // 5. Pure SUPERADMIN calls GET /api/v1/classes and GET /api/v1/classes/:classAId -> 403 Forbidden
    await request(server)
      .get('/api/v1/classes')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(403);

    await request(server)
      .get(`/api/v1/classes/${classARes.body.id}`)
      .set('Authorization', `Bearer ${saToken}`)
      .expect(403);
  });

  it('Scenario 3: Batch student enrollment, concurrency race on idx_unique_student_active_enrollment, transfer, drop & class-history BOLA isolation', async () => {
    const {
      server,
      teacher1,
      teacher2,
      student1,
      student2,
      student3,
      adminToken,
      teacher1Token,
      teacher2Token,
      student1Token,
    } = await seedActors();

    const hsk1 = await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1',
        name: 'Tiếng Trung HSK 1',
        level: CourseLevel.HSK1,
        defaultSessions: 24,
      })
      .expect(201);

    const hsk2 = await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK2',
        name: 'Tiếng Trung HSK 2',
        level: CourseLevel.HSK2,
        defaultSessions: 30,
      })
      .expect(201);

    const classA = await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1-K26-01',
        courseId: hsk1.body.id,
        teacherId: teacher2.id,
        scheduleDays: [1, 3, 5],
        scheduleStartTime: '18:00',
        scheduleEndTime: '19:30',
        startDate: '2026-11-02',
        status: ClassStatus.ACTIVE,
      })
      .expect(201);

    const classB = await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK2-K26-01',
        courseId: hsk2.body.id,
        teacherId: teacher1.id,
        scheduleDays: [2, 4, 6],
        scheduleStartTime: '19:30',
        scheduleEndTime: '21:00',
        startDate: '2026-11-03',
        status: ClassStatus.ACTIVE,
      })
      .expect(201);

    // 1. Batch-enroll Student 1 and Student 2 into Class A
    const batchEnrollRes = await request(server)
      .post(`/api/v1/classes/${classA.body.id}/enrollments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        studentIds: [student1.id, student2.id],
        enrolledDate: '2026-11-02',
      })
      .expect(200);

    expect(batchEnrollRes.body.enrolledCount).toBe(2);

    const [s1AfterBatch, s2AfterBatch] = await Promise.all([
      harness.prisma.user.findUniqueOrThrow({
        where: { id: student1.id },
        include: { studentProfile: true },
      }),
      harness.prisma.user.findUniqueOrThrow({
        where: { id: student2.id },
        include: { studentProfile: true },
      }),
    ]);
    expect(s1AfterBatch.status).toBe(UserStatus.ACTIVE);
    expect(s1AfterBatch.studentProfile?.currentClassId).toBe(classA.body.id);
    expect(s2AfterBatch.status).toBe(UserStatus.ACTIVE);
    expect(s2AfterBatch.studentProfile?.currentClassId).toBe(classA.body.id);

    // 2. Concurrency Race Condition Test: simultaneously enroll Student 3 into Class A and Class B
    const [raceResA, raceResB] = await Promise.all([
      request(server)
        .post(`/api/v1/classes/${classA.body.id}/enrollments`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ studentIds: [student3.id], enrolledDate: '2026-11-03' }),
      request(server)
        .post(`/api/v1/classes/${classB.body.id}/enrollments`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ studentIds: [student3.id], enrolledDate: '2026-11-03' }),
    ]);

    const raceStatuses = [raceResA.status, raceResB.status].sort((a, b) => a - b);
    expect(raceStatuses).toEqual([200, 409]);

    const s3ActiveEnrollments = await harness.prisma.enrollment.findMany({
      where: { studentId: student3.id, status: EnrollmentStatus.ACTIVE },
    });
    expect(s3ActiveEnrollments).toHaveLength(1);

    // 3. Class Transfer: future transferDate returns 400; valid date transfers Student 1 from Class A to Class B
    await request(server)
      .post(
        `/api/v1/classes/${classA.body.id}/enrollments/${student1.id}/transfer`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        targetClassId: classB.body.id,
        transferDate: '2099-01-01',
        reason: 'Thử chuyển lớp với ngày tương lai',
      })
      .expect(400);

    const transferRes = await request(server)
      .post(
        `/api/v1/classes/${classA.body.id}/enrollments/${student1.id}/transfer`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        targetClassId: classB.body.id,
        transferDate: '2026-11-10',
        reason: 'Vượt chuẩn đầu vào, chuyển lên lớp HSK2-K26-01',
      })
      .expect(200);

    expect(transferRes.body.status).toBe('TRANSFERRED');
    expect(transferRes.body.targetClassCode).toBe('HSK2-K26-01');

    const s1AfterTransfer = await harness.prisma.user.findUniqueOrThrow({
      where: { id: student1.id },
      include: { studentProfile: true, enrollments: true },
    });
    expect(s1AfterTransfer.studentProfile?.currentClassId).toBe(classB.body.id);
    expect(s1AfterTransfer.studentProfile?.assignedClass).toBe('HSK2-K26-01');

    const s1ClassAEnrollment = s1AfterTransfer.enrollments.find(
      (e) => e.classId === classA.body.id,
    );
    const s1ClassBEnrollment = s1AfterTransfer.enrollments.find(
      (e) => e.classId === classB.body.id,
    );
    expect(s1ClassAEnrollment?.status).toBe(EnrollmentStatus.TRANSFERRED);
    expect(s1ClassAEnrollment?.leftDate).not.toBeNull();
    expect(s1ClassBEnrollment?.status).toBe(EnrollmentStatus.ACTIVE);

    const rosterPath = `/api/v1/classes/${classA.body.id}?includeInactiveEnrollments=true`;
    const [teacherRoster, adminRoster] = await Promise.all(
      [teacher2Token, adminToken].map((token) =>
        request(server).get(rosterPath).set('Authorization', `Bearer ${token}`).expect(200),
      ),
    );
    const studentRow = (body: { enrollments: Array<{ studentId: string }> }) =>
      body.enrollments.find((entry) => entry.studentId === student1.id);
    expect(studentRow(teacherRoster.body)).toMatchObject({
      status: 'TRANSFERRED', studentEmail: null, studentPhone: null, reason: null, absencesCount: null,
    });
    expect(studentRow(adminRoster.body)).toMatchObject({ studentEmail: student1.email, studentPhone: student1.phone });

    // 4. Class History Isolation (GET /api/v1/students/:id/class-history)
    for (const viewerToken of [student1Token, adminToken]) {
      const historyRes = await request(server)
        .get(`/api/v1/students/${student1.id}/class-history`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .expect(200);

      expect(historyRes.body.currentClass).toBe('HSK2-K26-01');
      expect(historyRes.body.pastClasses).toHaveLength(1);
      expect(historyRes.body.pastClasses[0]?.classCode).toBe('HSK1-K26-01');
      expect(historyRes.body.pastClasses[0]?.enrollmentStatus).toBe(
        'TRANSFERRED',
      );
    }

    // Teacher 1 and Teacher 2 call GET /api/v1/students/:student1Id/class-history -> both 403 Forbidden
    for (const teacherToken of [teacher1Token, teacher2Token]) {
      await request(server)
        .get(`/api/v1/students/${student1.id}/class-history`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(403);
    }

    // 5. Drop Student: future leftDate returns 400; valid date drops Student 2 from Class A -> DROPPED & returns to PENDING_CLASS
    await request(server)
      .post(`/api/v1/classes/${classA.body.id}/enrollments/${student2.id}/drop`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        leftDate: '2099-01-01',
        reason: 'Thử rút lớp ngày tương lai',
      })
      .expect(400);

    const dropRes = await request(server)
      .post(`/api/v1/classes/${classA.body.id}/enrollments/${student2.id}/drop`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        leftDate: '2026-11-11',
        reason: 'Bảo lưu cá nhân 2 tháng',
      })
      .expect(200);

    expect(dropRes.body.status).toBe('DROPPED');

    const s2AfterDrop = await harness.prisma.user.findUniqueOrThrow({
      where: { id: student2.id },
      include: { studentProfile: true, enrollments: true },
    });
    expect(s2AfterDrop.status).toBe(UserStatus.PENDING_CLASS);
    expect(s2AfterDrop.studentProfile?.currentClassId).toBeNull();
    expect(s2AfterDrop.enrollments[0]?.status).toBe(EnrollmentStatus.DROPPED);

    // ADMIN can still edit Student 2's internalNotes via PATCH /api/v1/students/:id while status remains PENDING_CLASS
    const patchS2Notes = await request(server)
      .patch(`/api/v1/students/${student2.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: UserStatus.PENDING_CLASS,
        internalNotes: 'Học viên bảo lưu sau 4 buổi tại lớp HSK1-K26-01',
      })
      .expect(200);

    expect(patchS2Notes.body.status).toBe(UserStatus.PENDING_CLASS);
    expect(patchS2Notes.body.internalNotes).toBe(
      'Học viên bảo lưu sau 4 buổi tại lớp HSK1-K26-01',
    );
  });

  it('allows reassigning a teacher today before the first scheduled lesson', async () => {
    const { server, adminToken, teacher1, teacher2 } = await seedActors();
    const course = await harness.prisma.course.create({
      data: { code: 'FUTURE', name: 'Future class', level: CourseLevel.HSK1 },
    });
    const today = resolveVnToday();
    const tomorrow = new Date(today.getTime() + 86_400_000);
    const created = await request(server)
      .post('/api/v1/classes').set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'FUTURE-CLASS', courseId: course.id, teacherId: teacher1.id,
        startDate: formatIsoDateUtc(tomorrow), scheduleDays: [1, 3, 5],
        scheduleStartTime: '17:00', scheduleEndTime: '18:00', totalSessions: 8,
      }).expect(201);
    await request(server)
      .patch(`/api/v1/classes/${created.body.id}`).set('Authorization', `Bearer ${adminToken}`)
      .send({ teacherId: teacher2.id, teacherAssignedFrom: formatIsoDateUtc(today) }).expect(200);
    const open = await harness.prisma.classTeacherAssignment.findFirstOrThrow({
      where: { classId: created.body.id, assignedTo: null },
    });
    expect(open).toMatchObject({ teacherId: teacher2.id, assignedFrom: today });
  });

  it('Scenario 4: Complete Class (READ_ONLY) & 7-Day Reopen Window with partial student re-enrollment safety', async () => {
    const {
      server,
      teacher1,
      teacher2,
      student1,
      student2,
      student3,
      adminToken,
      teacher1Token,
    } = await seedActors();

    const hsk1 = await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1',
        name: 'Tiếng Trung HSK 1',
        level: CourseLevel.HSK1,
        defaultSessions: 24,
      })
      .expect(201);

    const hsk2 = await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK2',
        name: 'Tiếng Trung HSK 2',
        level: CourseLevel.HSK2,
        defaultSessions: 30,
      })
      .expect(201);

    const classA = await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1-K26-01',
        courseId: hsk1.body.id,
        teacherId: teacher2.id,
        scheduleDays: [1, 3, 5],
        scheduleStartTime: '18:00',
        scheduleEndTime: '19:30',
        startDate: '2026-10-05',
        status: ClassStatus.ACTIVE,
      })
      .expect(201);

    const classB = await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK2-K26-01',
        courseId: hsk2.body.id,
        teacherId: teacher1.id,
        scheduleDays: [2, 4, 6],
        scheduleStartTime: '19:30',
        scheduleEndTime: '21:00',
        startDate: '2026-10-06',
        status: ClassStatus.ACTIVE,
      })
      .expect(201);

    // Prepare state: Student 1 transferred Class A -> Class B, Student 2 dropped from Class A, Student 3 active in Class B
    await request(server)
      .post(`/api/v1/classes/${classA.body.id}/enrollments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        studentIds: [student1.id, student2.id],
        enrolledDate: '2026-10-05',
      })
      .expect(200);

    await request(server)
      .post(
        `/api/v1/classes/${classA.body.id}/enrollments/${student1.id}/transfer`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        targetClassId: classB.body.id,
        transferDate: '2026-10-12',
        reason: 'Chuyển sang lớp HSK2-K26-01',
      })
      .expect(200);

    await request(server)
      .post(`/api/v1/classes/${classA.body.id}/enrollments/${student2.id}/drop`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ leftDate: '2026-10-14', reason: 'Bảo lưu' })
      .expect(200);

    await request(server)
      .post(`/api/v1/classes/${classB.body.id}/enrollments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentIds: [student3.id], enrolledDate: '2026-10-06' })
      .expect(200);

    // 1. Future actualEndDate returns 400; valid ADMIN complete -> COMPLETED, READ_ONLY, Teacher 1 activeClassesCount = 0
    await request(server)
      .post(`/api/v1/classes/${classB.body.id}/complete`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        actualEndDate: '2099-01-01',
        reason: 'Thử kết thúc lớp ngày tương lai',
      })
      .expect(400);

    const completeBRes = await request(server)
      .post(`/api/v1/classes/${classB.body.id}/complete`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        actualEndDate: '2026-11-10',
        reason: 'Hoàn thành chương trình HSK 2 đúng tiến độ',
      })
      .expect(200);

    expect(completeBRes.body.status).toBe(ClassStatus.COMPLETED);
    expect(completeBRes.body.accessMode).toBe('READ_ONLY');
    expect(completeBRes.body.capabilities).toEqual({
      canEditClass: false,
      canManageEnrollments: false,
      canComplete: false,
      canReopen: true,
    });

    const t1AfterCompleteB =
      await harness.prisma.teacherProfile.findUniqueOrThrow({
        where: { userId: teacher1.id },
      });
    expect(t1AfterCompleteB.activeClassesCount).toBe(0);

    // Student 1 and Student 3 return to PENDING_CLASS with COMPLETED enrollment in Class B,
    // while Student 1's TRANSFERRED and Student 2's DROPPED enrollments in Class A remain untouched
    const [s1AfterCompleteB, s3AfterCompleteB, classAEnrollmentsCheck] =
      await Promise.all([
        harness.prisma.user.findUniqueOrThrow({
          where: { id: student1.id },
          include: { studentProfile: true, enrollments: true },
        }),
        harness.prisma.user.findUniqueOrThrow({
          where: { id: student3.id },
          include: { studentProfile: true, enrollments: true },
        }),
        harness.prisma.enrollment.findMany({
          where: { classId: classA.body.id },
        }),
      ]);

    expect(s1AfterCompleteB.status).toBe(UserStatus.PENDING_CLASS);
    expect(s1AfterCompleteB.studentProfile?.currentClassId).toBeNull();
    expect(
      s1AfterCompleteB.enrollments.find((e) => e.classId === classB.body.id)
        ?.status,
    ).toBe(EnrollmentStatus.COMPLETED);

    expect(s3AfterCompleteB.status).toBe(UserStatus.PENDING_CLASS);
    expect(s3AfterCompleteB.studentProfile?.currentClassId).toBeNull();

    const s1InClassA = classAEnrollmentsCheck.find(
      (e) => e.studentId === student1.id,
    );
    const s2InClassA = classAEnrollmentsCheck.find(
      (e) => e.studentId === student2.id,
    );
    expect(s1InClassA?.status).toBe(EnrollmentStatus.TRANSFERRED);
    expect(s2InClassA?.status).toBe(EnrollmentStatus.DROPPED);

    // 2. Teacher 1 (final teacher of completed Class B) calls GET /api/v1/classes/:classBId -> 200 OK with READ_ONLY
    const t1CompletedBView = await request(server)
      .get(`/api/v1/classes/${classB.body.id}`)
      .set('Authorization', `Bearer ${teacher1Token}`)
      .expect(200);
    expect(t1CompletedBView.body.accessMode).toBe('READ_ONLY');
    expect(t1CompletedBView.body.effectiveRole).toBe('TEACHER');
    expect(t1CompletedBView.body.capabilities).toEqual({
      canEditClass: false,
      canManageEnrollments: false,
      canComplete: false,
      canReopen: false,
    });

    // 3. Attempting PATCH or POST enrollments on completed Class B returns 400 BadRequestException
    await request(server)
      .patch(`/api/v1/classes/${classB.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notes: 'Thử sửa lớp đã kết thúc' })
      .expect(400);

    await request(server)
      .post(`/api/v1/classes/${classB.body.id}/enrollments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentIds: [student2.id], enrolledDate: '2026-11-11' })
      .expect(400);

    // 4. Enroll Student 1 into new Class C (ACTIVE), while Student 3 remains PENDING_CLASS.
    // Reopening Class B within 7 days restores Student 3 to ACTIVE in Class B while keeping Student 1 safely ACTIVE in Class C!
    const classC = await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK2-K26-02',
        courseId: hsk2.body.id,
        teacherId: teacher2.id,
        scheduleDays: [2, 4, 6],
        scheduleStartTime: '18:00',
        scheduleEndTime: '19:30',
        startDate: '2026-11-11',
        status: ClassStatus.ACTIVE,
      })
      .expect(201);

    await request(server)
      .post(`/api/v1/classes/${classC.body.id}/enrollments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentIds: [student1.id], enrolledDate: '2026-11-11' })
      .expect(200);

    const reopenRes = await request(server)
      .post(`/api/v1/classes/${classB.body.id}/reopen`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Mở lại lớp để nhập bổ sung đánh giá cuối khóa' })
      .expect(200);

    expect(reopenRes.body.status).toBe(ClassStatus.ACTIVE);
    expect(reopenRes.body.accessMode).toBe('FULL');
    expect(reopenRes.body.effectiveRole).toBe('ADMIN');
    expect(reopenRes.body.capabilities).toEqual({
      canEditClass: true,
      canManageEnrollments: true,
      canComplete: true,
      canReopen: false,
    });
    expect(reopenRes.body.reopenSummary).toEqual({
      restoredStudentsCount: 1,
      skippedStudentsCount: 1,
    });

    const [s1AfterReopen, s3AfterReopen] = await Promise.all([
      harness.prisma.user.findUniqueOrThrow({
        where: { id: student1.id },
        include: { studentProfile: true, enrollments: true },
      }),
      harness.prisma.user.findUniqueOrThrow({
        where: { id: student3.id },
        include: { studentProfile: true, enrollments: true },
      }),
    ]);

    // Student 1 stays ACTIVE in Class C and COMPLETED in Class B
    expect(s1AfterReopen.status).toBe(UserStatus.ACTIVE);
    expect(s1AfterReopen.studentProfile?.currentClassId).toBe(classC.body.id);
    expect(
      s1AfterReopen.enrollments.find((e) => e.classId === classB.body.id)
        ?.status,
    ).toBe(EnrollmentStatus.COMPLETED);
    expect(
      s1AfterReopen.enrollments.find((e) => e.classId === classC.body.id)
        ?.status,
    ).toBe(EnrollmentStatus.ACTIVE);

    // Student 3 is restored to ACTIVE in Class B
    expect(s3AfterReopen.status).toBe(UserStatus.ACTIVE);
    expect(s3AfterReopen.studentProfile?.currentClassId).toBe(classB.body.id);
    expect(
      s3AfterReopen.enrollments.find((e) => e.classId === classB.body.id)
        ?.status,
    ).toBe(EnrollmentStatus.ACTIVE);

    // 5. Complete Class B again and simulate closedAt > 7 days ago -> reopen returns 400 BadRequestException
    await request(server)
      .post(`/api/v1/classes/${classB.body.id}/complete`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ actualEndDate: '2026-11-10', reason: 'Đóng lớp hoàn tất' })
      .expect(200);

    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await harness.prisma.class.update({
      where: { id: classB.body.id },
      data: { closedAt: eightDaysAgo },
    });

    await request(server)
      .post(`/api/v1/classes/${classB.body.id}/reopen`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Thử mở lại sau 8 ngày' })
      .expect(400);
  });

  it('Scenario 5: Composite [SUPERADMIN, TEACHER] BOLA academic data masking & Class code rename syncs StudentProfile.assignedClass', async () => {
    const { server, teacher1, student1, adminToken } = await seedActors();
    const passwordHash = await bcrypt.hash('Password123', 10);

    // Create a composite [SUPERADMIN, TEACHER] user (without ADMIN role)
    const compositeSaTeacher = await harness.prisma.user.create({
      data: {
        email: 'p3.sateacher@webedu.vn',
        phone: '0930000099',
        fullName: 'Composite SA Teacher',
        passwordHash,
        roles: [Role.SUPERADMIN, Role.TEACHER],
        status: UserStatus.ACTIVE,
        teacherProfile: { create: { activeClassesCount: 0 } },
      },
    });

    const compositeLogin = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: compositeSaTeacher.email, password: 'Password123' })
      .expect(200);
    const compositeToken = extractAuthCookie(compositeLogin).jwtToken;

    const hsk1 = await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1',
        name: 'Tiếng Trung HSK 1',
        level: CourseLevel.HSK1,
        defaultSessions: 24,
      })
      .expect(201);

    const classA = await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1-K26-01',
        courseId: hsk1.body.id,
        teacherId: teacher1.id,
        scheduleDays: [1, 3, 5],
        scheduleStartTime: '18:00',
        scheduleEndTime: '19:30',
        startDate: '2026-11-02',
        status: ClassStatus.ACTIVE,
      })
      .expect(201);

    // Enroll student1 into Class A, drop, then re-enroll into Class A so student1 has both active class and pastClasses
    await request(server)
      .post(`/api/v1/classes/${classA.body.id}/enrollments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentIds: [student1.id], enrolledDate: '2026-11-02' })
      .expect(200);

    await request(server)
      .post(`/api/v1/classes/${classA.body.id}/enrollments/${student1.id}/drop`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ leftDate: '2026-11-05', reason: 'Tạm nghỉ ngắn hạn' })
      .expect(200);

    await request(server)
      .post(`/api/v1/classes/${classA.body.id}/enrollments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentIds: [student1.id], enrolledDate: '2026-11-09' })
      .expect(200);

    // 1. Composite [SUPERADMIN, TEACHER] calls GET /api/v1/students/:id -> academic class fields are masked
    const compositeStudentDetail = await request(server)
      .get(`/api/v1/students/${student1.id}`)
      .set('Authorization', `Bearer ${compositeToken}`)
      .expect(200);

    expect(compositeStudentDetail.body.assignedClass).toBeNull();
    expect(compositeStudentDetail.body.currentClassId).toBeNull();
    expect(compositeStudentDetail.body.enrolledAt).toBeNull();
    expect(compositeStudentDetail.body.pastClasses).toBeUndefined();
    expect(compositeStudentDetail.body.classHistory).toBeUndefined();

    // 2. ADMIN renames Class A code via PATCH /api/v1/classes/:id -> StudentProfile.assignedClass is synced
    const renamedClass = await request(server)
      .patch(`/api/v1/classes/${classA.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: 'HSK1-K26-VIP' })
      .expect(200);

    expect(renamedClass.body.code).toBe('HSK1-K26-VIP');

    const adminStudentDetail = await request(server)
      .get(`/api/v1/students/${student1.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(adminStudentDetail.body.assignedClass).toBe('HSK1-K26-VIP');
    expect(adminStudentDetail.body.currentClassId).toBe(classA.body.id);
    expect(adminStudentDetail.body.pastClasses).toHaveLength(1);
    expect(adminStudentDetail.body.pastClasses[0]?.classCode).toBe('HSK1-K26-VIP');
  });

  it('Scenario 6 (Hardening): excludeClassId, live getClassById scheduleConflictWarning, future enrollment date blocks, inactive student transfer block, and same-day transfer reopen', async () => {
    const { server, teacher1, teacher2, student1, student2, adminToken } = await seedActors();

    const hsk1 = await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1-HARDEN',
        name: 'HSK 1 Hardening',
        level: CourseLevel.HSK1,
        defaultSessions: 24,
      })
      .expect(201);

    const class1 = await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1-H1',
        courseId: hsk1.body.id,
        teacherId: teacher1.id,
        scheduleDays: [1, 3, 5],
        scheduleStartTime: '18:00',
        scheduleEndTime: '19:30',
        startDate: '2026-10-05',
        status: ClassStatus.ACTIVE,
      })
      .expect(201);

    const class2 = await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1-H2',
        courseId: hsk1.body.id,
        teacherId: teacher1.id,
        scheduleDays: [1, 3, 5],
        scheduleStartTime: '18:30',
        scheduleEndTime: '20:00',
        startDate: '2026-10-12',
        status: ClassStatus.ACTIVE,
      })
      .expect(201);
    expect(class2.body.scheduleConflictWarning).toContain('HSK1-H1');

    const class3 = await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1-H3',
        courseId: hsk1.body.id,
        teacherId: teacher2.id,
        scheduleDays: [2, 4],
        scheduleStartTime: '09:00',
        scheduleEndTime: '10:30',
        startDate: '2026-10-06',
        status: ClassStatus.ACTIVE,
      })
      .expect(201);

    // P2-4: GET /classes/:id computes live scheduleConflictWarning
    const detail2 = await request(server)
      .get(`/api/v1/classes/${class2.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(detail2.body.scheduleConflictWarning).toContain('HSK1-H1');

    // P2-5: excludeClassId excludes source class from paged results and total
    const excludedList = await request(server)
      .get(`/api/v1/classes?excludeClassId=${class1.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(excludedList.body.total).toBe(2);
    expect(excludedList.body.items.map((c: { id: string }) => c.id)).not.toContain(class1.body.id);

    // P1-2 / SEC-03: Future enrolledDate and future enrolledAt rejected with 400
    await request(server)
      .post(`/api/v1/classes/${class1.body.id}/enrollments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentIds: [student1.id], enrolledDate: '2099-01-01' })
      .expect(400);

    await request(server)
      .post(`/api/v1/students/${student1.id}/assign-initial-class`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ classNameOrId: class1.body.code, enrolledAt: '2099-01-01' })
      .expect(400);

    // SEC-01: Deactivated student cannot be transferred out of class
    await request(server)
      .post(`/api/v1/classes/${class1.body.id}/enrollments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentIds: [student2.id], enrolledDate: '2026-11-01' })
      .expect(200);
    await harness.prisma.user.update({
      where: { id: student2.id },
      data: { status: UserStatus.INACTIVE },
    });
    await request(server)
      .post(`/api/v1/classes/${class1.body.id}/enrollments/${student2.id}/transfer`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetClassId: class3.body.id, transferDate: '2026-11-05' })
      .expect(400);

    // P2-3: Student enrolled in H1, transferred same-day (2026-11-05) into H2, H2 closed on 2026-11-05 and reopened -> restored!
    await request(server)
      .post(`/api/v1/classes/${class1.body.id}/enrollments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentIds: [student1.id], enrolledDate: '2026-11-01' })
      .expect(200);
    await request(server)
      .post(`/api/v1/classes/${class1.body.id}/enrollments/${student1.id}/transfer`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetClassId: class2.body.id, transferDate: '2026-11-05' })
      .expect(200);
    await request(server)
      .post(`/api/v1/classes/${class2.body.id}/complete`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ actualEndDate: '2026-11-05', reason: 'Đóng lớp H2' })
      .expect(200);
    const reopenedH2 = await request(server)
      .post(`/api/v1/classes/${class2.body.id}/reopen`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Mở lại lớp H2 kiểm tra khôi phục' })
      .expect(200);

    expect(reopenedH2.body.reopenSummary?.restoredStudentsCount).toBe(1);
    expect(reopenedH2.body.scheduleConflictWarning).toContain('HSK1-H1');
  });

  it('Scenario 7 (Dev #5): Reassignment validates real SCHEDULED sessions, catches tail extension conflict with rollback, and ignores CANCELLED sessions', async () => {
    const { server, teacher1, teacher2, adminToken } = await seedActors();
    const today = resolveVnToday();
    const daysToNextMonday = ((8 - today.getUTCDay()) % 7) || 7;
    const onSchedule = (offset: number) =>
      formatIsoDateUtc(new Date(today.getTime() + (daysToNextMonday + offset) * 86_400_000));
    const reassignmentDate = formatIsoDateUtc(today);

    const hsk1 = await request(server)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1-D5',
        name: 'HSK 1 Dev 5',
        level: CourseLevel.HSK1,
        defaultSessions: 6,
      })
      .expect(201);

    // 1. Class A starts with 6 sessions on Mon/Wed/Fri 18:00-19:30 starting next Monday
    const classA = await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1-D5-A',
        courseId: hsk1.body.id,
        teacherId: teacher1.id,
        scheduleDays: [1, 3, 5],
        scheduleStartTime: '18:00',
        scheduleEndTime: '19:30',
        startDate: onSchedule(0),
        totalSessions: 6,
        status: ClassStatus.ACTIVE,
      })
      .expect(201);

    // teacher2 leads Class B on Mon/Wed/Fri 18:30-20:00 starting two weeks after A
    await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1-D5-B',
        courseId: hsk1.body.id,
        teacherId: teacher2.id,
        scheduleDays: [1, 3, 5],
        scheduleStartTime: '18:30',
        scheduleEndTime: '20:00',
        startDate: onSchedule(14),
        totalSessions: 6,
        status: ClassStatus.ACTIVE,
      })
      .expect(201);

    // Combined totalSessions 6 -> 12 + teacherId = teacher2 (effective today) MUST reject 409 & rollback DB
    await request(server)
      .patch(`/api/v1/classes/${classA.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        totalSessions: 12,
        teacherId: teacher2.id,
        teacherAssignedFrom: reassignmentDate,
      })
      .expect(409);

    const afterRollback = await harness.prisma.class.findUniqueOrThrow({
      where: { id: classA.body.id },
      select: { teacherId: true, totalSessions: true },
    });
    expect(afterRollback.teacherId).toBe(teacher1.id);
    expect(afterRollback.totalSessions).toBe(6);

    // 2. Class D (teacher1, Sat [6] 14:00-15:30) vs Class C (teacher2, Tue/Thu 08:00-09:30 + MANUAL session on the third Saturday)
    const classD = await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1-D5-D',
        courseId: hsk1.body.id,
        teacherId: teacher1.id,
        scheduleDays: [6],
        scheduleStartTime: '14:00',
        scheduleEndTime: '15:30',
        startDate: onSchedule(5),
        totalSessions: 4,
        status: ClassStatus.ACTIVE,
      })
      .expect(201);

    const classC = await request(server)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HSK1-D5-C',
        courseId: hsk1.body.id,
        teacherId: teacher2.id,
        scheduleDays: [2, 4],
        scheduleStartTime: '08:00',
        scheduleEndTime: '09:30',
        startDate: onSchedule(1),
        totalSessions: 4,
        status: ClassStatus.ACTIVE,
      })
      .expect(201);

    const manualRes = await request(server)
      .post(`/api/v1/classes/${classC.body.id}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sessionDate: onSchedule(19),
        startTime: '14:30',
        endTime: '16:00',
        reason: 'Bổ sung buổi ôn thi',
      })
      .expect(201);

    await request(server)
      .patch(`/api/v1/classes/${classD.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        teacherId: teacher2.id,
        teacherAssignedFrom: reassignmentDate,
      })
      .expect(409);

    // 3. Once the conflicting MANUAL session is CANCELLED, reassignment effective today succeeds 200!
    await request(server)
      .post(`/api/v1/sessions/${manualRes.body.session.id}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Hủy buổi ôn để tránh trùng lịch' })
      .expect(201);

    const okReassign = await request(server)
      .patch(`/api/v1/classes/${classD.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        teacherId: teacher2.id,
        teacherAssignedFrom: reassignmentDate,
      })
      .expect(200);
    expect(okReassign.body.teacherId).toBe(teacher2.id);
  });
});
