import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/auth/auth.types.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { CreateSectionDto, ReorderSectionsDto, UpdateSectionDto } from './dto/sections.dto.js';
import { SectionCrudService } from './services/section-crud.service.js';

@Controller('assessments/:assessmentId/sections')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AssessmentSectionsController {
  constructor(private readonly sections: SectionCrudService) {}

  @Post()
  @Roles(Role.TEACHER, Role.ADMIN)
  create(
    @Param('assessmentId', new ParseUUIDPipe({ version: '4' })) assessmentId: string,
    @Body() dto: CreateSectionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sections.create(assessmentId, dto, user);
  }

  @Patch(':sectionId')
  @Roles(Role.TEACHER, Role.ADMIN)
  update(
    @Param('assessmentId', new ParseUUIDPipe({ version: '4' })) assessmentId: string,
    @Param('sectionId', new ParseUUIDPipe({ version: '4' })) sectionId: string,
    @Body() dto: UpdateSectionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sections.update(assessmentId, sectionId, dto, user);
  }

  @Delete(':sectionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(Role.TEACHER, Role.ADMIN)
  remove(
    @Param('assessmentId', new ParseUUIDPipe({ version: '4' })) assessmentId: string,
    @Param('sectionId', new ParseUUIDPipe({ version: '4' })) sectionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sections.remove(assessmentId, sectionId, user);
  }

  @Put('reorder')
  @Roles(Role.TEACHER, Role.ADMIN)
  reorder(
    @Param('assessmentId', new ParseUUIDPipe({ version: '4' })) assessmentId: string,
    @Body() dto: ReorderSectionsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sections.reorder(assessmentId, dto, user);
  }
}
