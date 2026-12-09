const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Monorepo: watch the whole workspace and resolve from both node_modules trees.
config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// @catat/shared ships raw TypeScript source (packages/shared/src). Point it at
// the real package directory so Metro follows the workspace symlink; Metro 0.88
// has no transformIgnorePatterns and transforms every resolved file with Babel.
// NativeWind's JSX runtime imports react-native-css-interop, which Bun's
// isolated install nests under nativewind instead of hoisting to the root.
const cssInteropRoot = path.dirname(
  require.resolve('react-native-css-interop/package.json', {
    paths: [require.resolve('nativewind/package.json')],
  })
);
config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  '@catat/shared': path.resolve(workspaceRoot, 'packages/shared'),
  'react-native-css-interop': cssInteropRoot,
};

module.exports = withNativeWind(config, { input: './global.css' });
