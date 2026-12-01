import path from 'node:path';
import os from 'node:os';

function apiFor(platform) {
  return platform === 'win32' ? path.win32 : path;
}

function normalizeSeparators(value, separator) {
  return value.replace(/[\\/]/g, separator);
}

export function resolveCredentialDirectory({
  configuredDirectory,
  projectRoot,
  currentDirectory = process.cwd(),
  localAppData = process.env.LOCALAPPDATA,
  homeDirectory = os.homedir(),
  platform = process.platform,
}) {
  const paths = apiFor(platform);
  const separator = platform === 'win32' ? '\\' : '/';
  const normalizedRoot = normalizeSeparators(projectRoot, separator);
  const normalizedCwd = normalizeSeparators(currentDirectory, separator);
  const repoRoot = paths.resolve(normalizedRoot);
  const requested = typeof configuredDirectory === 'string' && configuredDirectory.trim()
    ? configuredDirectory.trim()
    : (localAppData
      ? paths.join(localAppData, 'TechVerse-2.0', 'credentials')
      : paths.join(homeDirectory, '.techverse-2.0', 'credentials'));
  const resolvedDirectory = paths.resolve(normalizedCwd, normalizeSeparators(requested, separator));
  const relative = paths.relative(repoRoot, resolvedDirectory);
  const insideRepository = relative === ''
    || (!paths.isAbsolute(relative) && relative !== '..'
      && !relative.startsWith(`..${paths.sep}`));

  if (insideRepository) {
    throw new Error('Credential output directory must be outside the project repository.');
  }
  return resolvedDirectory;
}

export function assertExistingPresidentIdentity(account, configuredDisplayName) {
  if (configuredDisplayName && account.display_name !== configuredDisplayName) {
    throw new Error('Existing tv2-president account display name does not match PRESIDENT_DISPLAY_NAME.');
  }
}
