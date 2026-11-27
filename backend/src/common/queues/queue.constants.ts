export const MAIL_QUEUE = 'webedu-mail';
export const AI_GRADING_QUEUE = 'webedu-ai-grading';
export const DOCUMENT_IMPORT_QUEUE = 'webedu-document-import';
export const NOTIFICATIONS_SCHEDULER_QUEUE = 'webedu-notif-scheduler';

export interface NotificationTickJobData {
  trigger: 'scheduler';
}
