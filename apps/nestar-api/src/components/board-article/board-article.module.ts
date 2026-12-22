import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import BoardArticleSchema from '../../schemas/BoardArticle.model';
import { BoardArticleResolver } from './board-article.resolver';
import { BoardArticleService } from './board-article.service';
import { AuthModule } from '../auth/auth.module';
import { MemberModule } from '../member/member.module';
import { ViewModule } from '../view/view.module';
import { LikeModule } from '../like/like.module';

@Module({
	imports: [
		// 'BoardArticle' nomi bilan sxemani ro'yxatdan o'tkazamiz → service'da @InjectModel('BoardArticle') shu nomni oladi
		MongooseModule.forFeature([{ name: 'BoardArticle', schema: BoardArticleSchema }]),
		AuthModule, // guard'lar (AuthGuard, RolesGuard) ichidagi AuthService uchun
		MemberModule, // MemberService: memberArticles hisoblagichi va memberData uchun
		ViewModule, // ViewService: maqola ko'rilganini yozish uchun
		LikeModule, // LikeService: likeTargetBoardArticle + meLiked uchun
	],
	providers: [BoardArticleResolver, BoardArticleService],
	exports: [BoardArticleService], // keyingi darslarda (comment, like) boshqa modullar ishlatishi uchun
})
export class BoardArticleModule {}