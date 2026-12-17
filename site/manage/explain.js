// What a refusal from the hub means, in the page's words (worker/src/reply.ts has the hub's).
const BY_STATUS = {
  400: "השם צריך להיות באורך של 1 עד 64 תווים",
  404: "המחשב כבר לא ברשימה",
  409: "המצב של המחשב השתנה בינתיים. כדאי לרענן את הרשימה",
  503: "בשרת חסרות הגדרות להוספת מחשבים (DEVICE_HUB ו-ADMIN_KEY)",
};

export const explain = (error) => BY_STATUS[error.status] ?? `משהו השתבש: ${error.message}`;
