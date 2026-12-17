// What a refusal from the hub means, as a page text (worker/src/reply.ts has the hub's words).
import { reasonOf } from "../i18n/text.js";

const BY_STATUS = {
  400: "manage.refused.name",
  404: "manage.refused.gone",
  409: "manage.refused.changed",
  503: "manage.refused.notSetUp",
};

/** The text that explains `error`, as [key, values]. */
export const explain = (error) =>
  BY_STATUS[error.status] ? [BY_STATUS[error.status]] : ["manage.refused.other", { reason: reasonOf(error) }];
