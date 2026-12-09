// Bun's isolated install links babel-preset-expo and its Babel plugins under the
// expo package instead of hoisting them, so resolve them from expo explicitly.
const expoPreset = require.resolve('babel-preset-expo', {
  paths: [require.resolve('expo/package.json')],
});
const jsxPlugin = require.resolve('@babel/plugin-transform-react-jsx', {
  paths: [expoPreset],
});

// Same plugins as nativewind/babel, with the JSX plugin resolved to a real path.
// Reanimated is not a dependency here; babel-preset-expo adds its worklets plugin
// when Reanimated is installed, and css-interop only needs it for animated styles.
const nativewindPlugins = require('nativewind/babel')()
  .plugins.filter(
    (plugin) =>
      (Array.isArray(plugin) ? plugin[0] : plugin) !== 'react-native-reanimated/plugin'
  )
  .map((plugin) =>
    Array.isArray(plugin) && plugin[0] === '@babel/plugin-transform-react-jsx'
      ? [jsxPlugin, plugin[1]]
      : plugin
  );

const nativewindPreset = () => ({ plugins: nativewindPlugins });

module.exports = function (api) {
  api.cache(true);
  return {
    presets: [[expoPreset, { jsxImportSource: 'nativewind' }], nativewindPreset],
  };
};
