// What an entry is, by its extension as Explorer tells files apart, for the icon of its row: a
// folder, a picture, a video, a sound, an archive, a document, a sheet, code, a program or a file.
const KINDS = {
  image: "jpg jpeg png gif bmp webp svg ico tif tiff heic raw",
  video: "mp4 mkv avi mov wmv webm m4v mpg mpeg",
  audio: "mp3 wav flac aac ogg m4a wma opus",
  archive: "zip rar 7z tar gz tgz bz2 xz cab iso",
  doc: "pdf doc docx txt rtf odt md log ppt pptx",
  sheet: "xls xlsx xlsm csv ods",
  code: "js mjs ts json ps1 psm1 bat cmd py html htm css xml ini cfg yaml yml sh go c cpp cs java",
  app: "exe msi dll sys com scr appx msix lnk",
};
const BY_EXTENSION = new Map(Object.entries(KINDS).flatMap(([kind, list]) => list.split(" ").map((ext) => [ext, kind])));

/** The kind of `entry` ({name, dir}): "folder", "file" or one of KINDS. */
export function kindOf({ name, dir }) {
  if (dir) return "folder";
  const dot = name.lastIndexOf(".");
  return (dot > 0 && BY_EXTENSION.get(name.slice(dot + 1).toLowerCase())) || "file";
}
