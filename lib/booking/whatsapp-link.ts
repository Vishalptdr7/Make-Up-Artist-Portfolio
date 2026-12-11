export function whatsAppDraftLink(phone: string, message: string) {
  return "https://api.whatsapp.com/send/?phone=" + encodeURIComponent(phone)
    + "&text=" + encodeURIComponent(message) + "&type=phone_number&app_absent=0";
}
