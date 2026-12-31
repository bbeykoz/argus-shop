import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import {
  boardCreateSchema,
  boardVoteSchema,
  type BoardCreateInput,
  type BoardVoteInput,
} from './boards.schemas.js';
import { BoardsService } from './boards.service.js';

/** Kullanıcının "Birlikte seçelim" listeleri (ADR-0143). */
@Controller('v1/me/boards')
export class MyBoardsController {
  constructor(private readonly boards: BoardsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.boards.mine(user);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(boardCreateSchema)) body: BoardCreateInput,
  ) {
    return this.boards.create(user, body);
  }

  @Delete(':token')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('token') token: string) {
    await this.boards.remove(user, token);
  }
}

/** Bağlantıyla açılan liste ve oylar: giriş gerekmez, bağlantı arama motorlarına kapalıdır. */
@Public()
@Controller('v1/boards')
export class BoardsController {
  constructor(private readonly boards: BoardsService) {}

  @Get(':token')
  view(@Ctx() ctx: RequestContext, @Param('token') token: string) {
    return this.boards.view(ctx.market, ctx.locale, token);
  }

  @Put(':token/votes')
  vote(
    @Ctx() ctx: RequestContext,
    @Param('token') token: string,
    @Body(new ZodBodyPipe(boardVoteSchema)) body: BoardVoteInput,
  ) {
    return this.boards.vote(ctx.market, token, body);
  }
}
