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
		// register the schema under the name 'BoardArticle' → the service gets it with @InjectModel('BoardArticle')
		MongooseModule.forFeature([{ name: 'BoardArticle', schema: BoardArticleSchema }]),
		AuthModule, // for the AuthService inside the guards (AuthGuard, RolesGuard)
		MemberModule, // MemberService: for the memberArticles counter and memberData
		ViewModule, // ViewService: to record that an article was viewed
		LikeModule, // LikeService: for likeTargetBoardArticle + meLiked
	],
	providers: [BoardArticleResolver, BoardArticleService],
	exports: [BoardArticleService], // so that other modules can use it in later lessons (comment, like)
})
export class BoardArticleModule {}