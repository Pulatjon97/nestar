import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import FollowSchema from '../../schemas/Follow.model';
import { FollowResolver } from './follow.resolver';
import { FollowService } from './follow.service';
import { AuthModule } from '../auth/auth.module';
import { MemberModule } from '../member/member.module';

@Module({
	imports: [
		MongooseModule.forFeature([{ name: 'Follow', schema: FollowSchema }]),
		AuthModule, // for the guards
		MemberModule, // getMember (does the target exist?) + memberStatsEditor (memberFollowers / memberFollowings)
	],
	providers: [FollowResolver, FollowService],
	exports: [FollowService],
})
export class FollowModule {}