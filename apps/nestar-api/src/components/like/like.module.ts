import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import LikeSchema from '../../schemas/Like.model';
import { LikeService } from './like.service';

// Like has no resolver of its own — its APIs are in the member / property / board-article resolvers
@Module({
	imports: [MongooseModule.forFeature([{ name: 'Like', schema: LikeSchema }])],
	providers: [LikeService],
	exports: [LikeService], // used by the Member, Property and BoardArticle modules
})
export class LikeModule {}