import type { Locale } from "@/lib/locale";

const persianMessages: Readonly<Record<string, string>> = {
  "A user with this email already exists.": "این ایمیل قبلاً ثبت شده است",
  "No active account found with the given credentials.": "ایمیل یا گذرواژه درست نیست",
  "Email address is not verified.": "ابتدا ایمیلتان را تأیید کنید",
  "Email address is already verified.": "این ایمیل قبلاً تأیید شده است",
  "Invalid verification link.": "لینک تأیید معتبر نیست",
  "Invalid or expired verification link.": "لینک تأیید معتبر نیست یا مهلت استفاده از آن تمام شده است",
  "Invalid or expired code. Request a new code and try again.": "کد واردشده معتبر نیست یا مهلت آن تمام شده، کد جدید بگیرید",
  "Invalid password reset link.": "لینک بازیابی گذرواژه معتبر نیست",
  "Invalid or expired password reset link.": "لینک بازیابی گذرواژه معتبر نیست یا مهلت استفاده از آن تمام شده است",
  "Password has been reset successfully.": "گذرواژه تغییر کرد",
  "If an account exists for this email, a password reset link has been sent.": "اگر با این ایمیل ثبت‌نام کرده باشید، لینک بازیابی گذرواژه برایتان ارسال شده است",
  "Passwords do not match.": "گذرواژه و تکرار آن یکسان نیستند",
  "Current password is incorrect.": "گذرواژه فعلی درست نیست",
  "Choose a different password.": "گذرواژه‌ای متفاوت با گذرواژه قبلی انتخاب کنید",
  "This password is too common.": "این گذرواژه بسیار رایج است، گذرواژه دیگری انتخاب کنید",
  "This password is entirely numeric.": "گذرواژه نباید فقط عدد باشد",
  "This field is required.": "تکمیل این قسمت الزامی است",
  "This field may not be blank.": "این قسمت را خالی نگذارید",
  "Enter a valid email address.": "یک نشانی ایمیل معتبر وارد کنید",
  "Invalid or expired invitation token.": "لینک دعوت معتبر نیست یا مهلت استفاده از آن تمام شده است",
  "This invitation has expired.": "مهلت پذیرش این دعوت تمام شده است",
  "This invitation is not for your email address.": "این دعوت برای ایمیل دیگری ارسال شده است",
  "Profile images must be 5 MB or smaller.": "حجم تصویر پروفایل نباید بیشتر از ۵ مگابایت باشد",
  "Upload a JPEG, PNG, or WebP image with the correct extension.": "یک تصویر JPEG، PNG یا WebP با پسوند درست انتخاب کنید",
  "Upload a valid JPEG, PNG, or WebP image.": "یک تصویر معتبر JPEG، PNG یا WebP انتخاب کنید",
  "Profile images must be 4096 × 4096 pixels or smaller.": "حداکثر ابعاد تصویر پروفایل ۴۰۹۶ × ۴۰۹۶ پیکسل است",
  "Could not create an workspace. Please try again.": "فضای کاری ایجاد نشد، دوباره تلاش کنید",
  "Session not found.": "نشست پیدا نشد",
};

export function localizeAccountMessage(locale: Locale, message: string, fallback = "درخواست انجام نشد، دوباره تلاش کنید") {
  if (!message) return message;
  if (locale === "en" || /[\u0600-\u06ff]/.test(message)) return message.replace(/\.$/, "");
  const shortPassword = message.match(/^This password is too short\. It must contain at least (\d+) characters\.$/);
  if (shortPassword) {
    return `گذرواژه باید دست‌کم ${new Intl.NumberFormat("fa-IR").format(Number(shortPassword[1]))} کاراکتر داشته باشد`;
  }
  return Object.hasOwn(persianMessages, message) ? persianMessages[message] : fallback.replace(/\.$/, "");
}
