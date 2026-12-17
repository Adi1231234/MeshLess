// What a failed file request means, as a page text [key, values]: SFTP's status codes as words,
// the page's own texts as they are, and anything else as it came.
import { reasonOf } from "../i18n/text.js";
import { SftpError } from "./sftp/client.js";

const BY_CODE = { 2: "files.error.missing", 3: "files.error.denied" };

export function explainFiles(error) {
  if (error instanceof SftpError && BY_CODE[error.code]) return [BY_CODE[error.code]];
  if (error.key) return [error.key, error.values];
  return ["files.error.other", { reason: reasonOf(error) }];
}

/** The same, as a value for a text that has the reason in it: {key, values}. */
export function filesReason(error) {
  const [key, values] = explainFiles(error);
  return { key, values };
}
