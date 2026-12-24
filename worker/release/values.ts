// What the installer is told of the release it installs: the two values install/from-site.ps1 takes
// (docs/protocol.md, `POST /api/installer`). With them a new PC does not ask GitHub's API, which
// answers one public address only 60 times an hour (docs/findings.md).

export type Release = { tag_name: string; assets: { name: string; state: string; digest: string | null }[] };

// The repo and the program's file name, written only in install/release.ps1.
export function source(releasePs1: string): { repo: string; asset: string } {
  const value = (name: string, shape: string) => {
    const found = releasePs1.match(new RegExp(`^\\$${name} = '(${shape})'`, "m"));
    if (!found) throw new Error(`install/release.ps1 has no $${name}`);
    return found[1];
  };
  return { repo: value("PipeRepo", "[\\w.-]+/[\\w.-]+"), asset: value("PipeAsset", "[\\w.-]+") };
}

// The two lines, or an error: a release without its program, or without the SHA-256 GitHub published
// for it, is one no PC could install. Both patterns also keep a quote out of the script.
export function installerValues(release: Release, asset: string): string {
  const { tag_name: tag, assets } = release;
  if (!/^[\w.-]+$/.test(tag)) throw new Error(`"${tag}" is not a tag the installer can be told`);
  const program = assets.find((a) => a.name === asset && a.state === "uploaded");
  if (!program) throw new Error(`release ${tag} has no ${asset}`);
  const sha256 = program.digest?.match(/^sha256:([0-9a-f]{64})$/)?.[1];
  if (!sha256) throw new Error(`GitHub published no SHA-256 for the ${asset} of release ${tag}`);
  return `$PipeVersion = '${tag}'\n$PipeSha256 = '${sha256}'`;
}
