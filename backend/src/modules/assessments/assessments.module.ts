import { Module } from '@nestjs/common';
import { AssessmentsController } from './assessments.controller.js';
import { AssessmentSectionsController } from './assessment-sections.controller.js';
import { QuestionSchemaPolicy } from './policies/question-schema.policy.js';
import { AssessmentCrudService } from './services/assessment-crud.service.js';
import { AssessmentMediaAccessService } from './services/assessment-media-access.service.js';
import { DocumentImportService } from './services/document-import.service.js';
import { QuestionCrudService } from './services/question-crud.service.js';
import { SectionCrudService } from './services/section-crud.service.js';

@Module({
  controllers: [AssessmentsController, AssessmentSectionsController],
  providers: [
    QuestionSchemaPolicy,
    AssessmentCrudService,
    AssessmentMediaAccessService,
    QuestionCrudService,
    SectionCrudService,
    DocumentImportService,
  ],
  exports: [
    QuestionSchemaPolicy,
    AssessmentCrudService,
    AssessmentMediaAccessService,
    QuestionCrudService,
    SectionCrudService,
    DocumentImportService,
  ],
})
export class AssessmentsModule {}
