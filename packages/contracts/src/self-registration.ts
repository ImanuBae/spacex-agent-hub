import { z } from "zod";

const optionalText = (max: number, message: string) => z.string().trim().max(max, message).default("");

export const SelfRegistrationPerson = z.object({
  fullName: z.string().trim().min(1, "Nhập họ và tên.").max(120, "Họ và tên tối đa 120 ký tự."),
  email: z.string().trim().toLowerCase().pipe(z.email("Nhập email hợp lệ.").max(254)),
  phone: z.string().trim().max(30, "Nhập số điện thoại hợp lệ.")
    .refine(value => /^\+?[\d ().-]+$/.test(value) && /^\d{8,15}$/.test(value.replace(/\D/g, "")), "Nhập số điện thoại hợp lệ."),
  birthYear: z.string().trim().refine(value => !value || /^\d{4}$/.test(value) && Number(value) >= 1900 && Number(value) <= new Date().getUTCFullYear(), "Nhập năm sinh hợp lệ.").default(""),
  address: optionalText(300, "Địa chỉ tối đa 300 ký tự."),
  notes: optionalText(1000, "Ghi chú tối đa 1000 ký tự."),
}).strict();

export const CourseNoticesConsent = "Tôi đăng ký cho bản thân và đồng ý nhận thông báo về đăng ký và lịch học qua email và cổng học viên.";
export const RegistrationConsent = "Tôi đồng ý sử dụng thông tin đã nhập để xử lý đăng ký học.";
export const SelfRegistrationBrowserProof = z.object({ checkoutId: z.uuid(), browserKey: z.uuidv4() });

export const LearnerMembership = z.object({ learnerId: z.uuid(), branchId: z.uuid() });
export const LearnerMemberships = LearnerMembership.extend({ accountId: z.uuid(), memberships: z.array(LearnerMembership).min(1) });

export type CoursePreviewMode = "full" | "clip" | "locked";

export interface CourseOutlineLesson {
  id: string;
  title: string;
  durationSeconds: number | null;
  durationEstimated?: boolean;
  hasVideo: boolean;
  previewMode: CoursePreviewMode;
  previewLimitSeconds?: number;
  videoUrl?: string;
  videoEmbed?: string;
  videoTitle?: string;
  excerpt?: string;
}

export interface CourseOutlineModule {
  title: string;
  lessons: string[];
  items?: CourseOutlineLesson[];
}

export const CourseReviewInput = z.object({
  courseId: z.uuid(),
  rating: z.number().int().min(1, "Chọn từ 1 đến 5 sao.").max(5, "Chọn từ 1 đến 5 sao."),
  comment: z.string().trim().max(1000, "Nhận xét tối đa 1000 ký tự.").default(""),
}).strict();
export type CourseReviewInput = z.infer<typeof CourseReviewInput>;

export interface CourseReviewItem {
  id: string;
  reviewerName: string;
  rating: number;
  comment: string;
  updatedAt: string;
}

export type CourseRatingBreakdown = Record<"1" | "2" | "3" | "4" | "5", number>;

export interface PublicOffer {
  learning?: import("./catalog.js").LearningMetadata | null;
  packageId: string; packageCode: string; packageName: string;
  courseId: string; courseCode: string; courseName: string;
  goal: string; description: string; level: string; deliveryModes: string[];
  branchIds: string[]; priceVnd: number; sessionCount: number; sellable: boolean; selfStudy?: boolean;
  ratingAverage?: number; ratingCount?: number;
}

export type PublicOfferDetail = PublicOffer & {
  outline: CourseOutlineModule[];
  reviews?: CourseReviewItem[];
  ratingBreakdown?: CourseRatingBreakdown;
};

export interface PublicClass {
  id: string; branchId: string; courseId: string; packageId: string;
  code: string; name: string; mode: string; version: number;
  sessions?: { startsAt: string; endsAt: string }[];
  startsAt: string | null; sessionCount: number; availableSeats: number; selfPaced?: boolean;
}

export const OnlineCheckoutLimit = 20;

export function conflictingClasses<T extends Pick<PublicClass, "id" | "selfPaced" | "sessions">>(classes: T[]) {
  const sessions = classes.flatMap(cls => cls.selfPaced ? [] : (cls.sessions ?? []).map(session => ({ cls, ...session })));
  sessions.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  for (let i = 1; i < sessions.length; i++) {
    const first = sessions[i - 1], second = sessions[i];
    if (first.cls.id !== second.cls.id && Date.parse(second.startsAt) < Date.parse(first.endsAt)) return [first, second] as const;
  }
}
