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
		// 'Comment' nomi bilan sxemani ro'yxatdan o'tkazamiz → service'da @InjectModel('Comment')
		MongooseModule.forFeature([{ name: 'Comment', schema: CommentSchema }]),
		AuthModule, // guard'lar uchun (AuthService)
		// comment 3 xil narsaga yoziladi: member, property, maqola.
		// har birining comment hisoblagichini oshirish uchun ularning service'lari kerak:
		MemberModule, // → memberStatsEditor (memberComments)
		PropertyModule, // → propertyStatsEditor (propertyComments) — shuning uchun PropertyModule exports qildik
		BoardArticleModule, // → boardArticleStatsEditor (articleComments)
	],
	providers: [CommentResolver, CommentService],
	exports: [CommentService],
})
export class CommentModule {}