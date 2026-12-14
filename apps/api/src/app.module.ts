import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AuditService } from './audit/audit.service.js';
import { AuthController } from './auth/auth.controller.js';
import { AdminOpsController } from './admin-ops/admin-ops.controller.js';
import { AuthGuard } from './auth/auth.guard.js';
import { AuthService } from './auth/auth.service.js';
import { JwtService } from './auth/jwt.service.js';
import { SharedLimitService } from './common/shared-limit.service.js';
import { TokenStore } from './auth/token-store.js';
import { AllExceptionsFilter } from './common/exception.filter.js';
import { HealthController } from './health.controller.js';
import { CanaryController } from './canary/canary.controller.js';
import { CanaryService } from './canary/canary.service.js';
import { EventBus } from './events/event-bus.service.js';
import { EventsController } from './events/events.controller.js';
import { MailService } from './mail/mail.service.js';
import { MemberService } from './member/member.service.js';
import { OAuthController } from './oauth/oauth.controller.js';
import { OAuthService } from './oauth/oauth.service.js';
import { BlockController } from './block/block.controller.js';
import { CommentController } from './comment/comment.controller.js';
import { CommentService } from './comment/comment.service.js';
import { FollowController } from './follow/follow.controller.js';
import { FollowService } from './follow/follow.service.js';
import { AdminAuditInterceptor } from './common/admin-audit.interceptor.js';
import { ReportController } from './report/report.controller.js';
import { ReportService } from './report/report.service.js';
import { PhotoController } from './photo/photo.controller.js';
import { AutoTagService } from './photo/auto-tag.service.js';
import { PhotoCommandService } from './photo/photo-command.service.js';
import { PhotoQueryService } from './photo/photo-query.service.js';
import { FeedController } from './feed/feed.controller.js';
import { StorageController } from './storage/storage.controller.js';
import { StorageService } from './storage/storage.service.js';
import { BookingController } from './booking/booking.controller.js';
import { BookingService } from './booking/booking.service.js';
import { NotionSyncService } from './ops/notion-sync.service.js';
import { DeliveryController } from './delivery/delivery.controller.js';
import { MeetController } from './meet/meet.controller.js';
import { AnalyticsController } from './analytics/analytics.controller.js';
import { GatheringController, GatheringNotificationController, GatheringPlacePollController, GatheringTicketController } from './gathering/gathering.controller.js';
import { GatheringColorHuntController } from './gathering/gathering-color-hunt.controller.js';
import { GatheringTicketService } from './gathering/gathering-ticket.service.js';
import { GatheringPostController } from './gathering/gathering-post.controller.js';
import { CalendarController } from './calendar/calendar.controller.js';
import { CalendarService } from './calendar/calendar.service.js';
import { CalendarFeedService } from './calendar/calendar-feed.service.js';
import { GatheringSnapdayController } from './gathering/gathering-snapday.controller.js';
import { GatheringAiController } from './gathering/gathering-ai.controller.js';
import { GatheringAiSuggestController } from './gathering/gathering-ai-suggest.controller.js';
import { GatheringHelperController } from './gathering/gathering-helper.controller.js';
import { GatheringHelperService } from './gathering/gathering-helper.service.js';
import { GatheringAgentController } from './gathering/gathering-agent.controller.js';
import { GatheringAgentService } from './gathering/gathering-agent.service.js';
import { GatheringTicketNoticeController } from './gathering/gathering-ticket-notice.controller.js';
import { GatheringNotificationService } from './gathering/gathering-notification.service.js';
import { GatheringPlacePollService } from './gathering/gathering-place-poll.service.js';
import { GatheringService } from './gathering/gathering.service.js';
import { GatheringReminderService } from './gathering/gathering-reminder.service.js';
import { ScheduleModule } from '@nestjs/schedule';
import { BatchService } from './batch/batch.service.js';
import { ClientBrandController, PressController, PricingController, TestimonialController } from './showcase/showcase.controllers.js';
import { NewsletterController } from './showcase/newsletter.controller.js';
import { AssistantController } from './assistant/assistant.controller.js';
import { InquiryController } from './inquiry/inquiry.controller.js';
import { PortfolioController } from './portfolio/portfolio.controller.js';
import { MoodboardController } from './moodboard/moodboard.controller.js';
import { AdminSeriesController, SeriesController } from './series/series.controller.js';
import { SeriesService } from './series/series.service.js';
import { PrismaService } from './prisma/prisma.service.js';
import { AccountRecoveryController } from './recovery/account-recovery.controller.js';
import { AccountRecoveryService } from './recovery/account-recovery.service.js';
import { HolidayController, OutingPollController } from './outing/outing.controller.js';
import { HolidayService } from './outing/holiday.service.js';
import { OutingPollService } from './outing/outing-poll.service.js';

@Module({
  imports: [ScheduleModule.forRoot()],
  controllers: [HealthController, CanaryController, EventsController, AuthController, AdminOpsController, AccountRecoveryController, OAuthController, CommentController, FollowController, BlockController, ReportController, PhotoController, FeedController, StorageController, MoodboardController, SeriesController, AdminSeriesController, PortfolioController, InquiryController, BookingController, DeliveryController, MeetController, AnalyticsController, GatheringNotificationController, GatheringPlacePollController, GatheringTicketController, GatheringColorHuntController, GatheringSnapdayController, GatheringAiController, GatheringAiSuggestController, GatheringHelperController, GatheringAgentController, GatheringTicketNoticeController, GatheringPostController, GatheringController, TestimonialController, PressController, PricingController, ClientBrandController, NewsletterController, AssistantController, HolidayController, OutingPollController, CalendarController],
  providers: [
    PrismaService,
    CanaryService,
    EventBus,
    JwtService,
    TokenStore,
    SharedLimitService,
    AuditService,
    MemberService,
    AuthService,
    MailService,
    AccountRecoveryService,
    OAuthService,
    CommentService,
    FollowService,
    ReportService,
    PhotoQueryService,
    PhotoCommandService,
    StorageService,
    AutoTagService,
    SeriesService,
    BookingService,
    NotionSyncService,
    GatheringNotificationService,
    GatheringPlacePollService,
    HolidayService,
    OutingPollService,
    GatheringTicketService,
    GatheringReminderService,
    GatheringHelperService,
    GatheringAgentService,
    CalendarService,
    CalendarFeedService,
    GatheringService,
    BatchService,
    { provide: APP_INTERCEPTOR, useClass: AdminAuditInterceptor },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
