import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import FollowSchema from '../../schemas/Follow.model';
import { AuthModule } from '../auth/auth.module';
import { MemberModule } from '../member/member.module';
import { FollowService } from './follow.service';
import { FollowResolver } from './follow.resolver';

@Module({
	imports: [
		MongooseModule.forFeature([{ name: 'Follow', schema: FollowSchema }]),
		AuthModule, // AuthGuard / WithoutGuard need AuthService
		MemberModule, // FollowService uses MemberService (getMember, memberStatsEditor)
	],
	providers: [FollowService, FollowResolver],
})
export class FollowModule {}
