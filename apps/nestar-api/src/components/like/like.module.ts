import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import LikeSchema from '../../schemas/Like.model';
import { LikeService } from './like.service';

// Like o'zining resolver'iga ega emas — uning API'lari member / property / board-article resolver'larida
@Module({
	imports: [MongooseModule.forFeature([{ name: 'Like', schema: LikeSchema }])],
	providers: [LikeService],
	exports: [LikeService], // Member, Property, BoardArticle modullari ishlatadi
})
export class LikeModule {}