import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import CommentSchema from '../../schemas/Comment.model';
import { CommentResolver } from './comment.resolver';
import { CommentService } from './comment.service';
import { AuthModule } from '../auth/auth.module';
import { MemberModule } from '../member/member.module';
import { PropertyModule } from '../property/property.module';
import { BoardArticleModule } from '../board-article/board-article.module';

@Module({
	imports: [
		// Register the schema under the name 'Comment' → the service gets it with @InjectModel('Comment')
		MongooseModule.forFeature([{ name: 'Comment', schema: CommentSchema }]),
		AuthModule, // for the guards (AuthService)
		// a comment can be written on 3 kinds of things: a member, a property, an article.
		// to increase each one's comment counter we need their services:
		MemberModule, // → memberStatsEditor (memberComments)
		PropertyModule, // → propertyStatsEditor (propertyComments) — that's why we exported PropertyModule
		BoardArticleModule, // → boardArticleStatsEditor (articleComments)
	],
	providers: [CommentResolver, CommentService],
	exports: [CommentService],
})
export class CommentModule {}