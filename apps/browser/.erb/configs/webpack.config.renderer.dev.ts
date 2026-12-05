import 'webpack-dev-server';
import path from 'path';
import fs from 'fs';
import { buildSync } from 'esbuild';
import webpack from 'webpack';
import HtmlWebpackPlugin from 'html-webpack-plugin';
import { mergeWithRules } from 'webpack-merge';
import ReactRefreshWebpackPlugin from '@pmmmwh/react-refresh-webpack-plugin';
import ReactRefreshTypeScript from 'react-refresh-typescript';
import baseConfig from './webpack.config.base';
import webpackPaths from './webpack.paths';
import checkNodeEnv from '../scripts/check-node-env';

// When an ESLint server is running, we can't set the NODE_ENV so we'll check if it's
// at the dev webpack config is not accidentally run in a production environment
if (process.env.NODE_ENV === 'production') {
  checkNodeEnv('development');
}

const port = process.env.PORT || 1212;
const configuration: webpack.Configuration = {
  devtool: 'inline-source-map',

  mode: 'development',

  target: ['web', 'electron-renderer'],

  entry: process.env.KUDIUM_DUMMY
    ? [
        path.join(
          webpackPaths.srcRendererPath,
          '../development/dummyBootstrap.ts'
        ),
        path.join(webpackPaths.srcRendererPath, 'index.tsx'),
      ]
    : path.join(webpackPaths.srcRendererPath, 'index.tsx'),

  output: {
    path: webpackPaths.distRendererPath,
    publicPath: '/',
    filename: 'renderer.dev.js',
    library: {
      type: 'umd',
    },
  },

  module: {
    rules: [
      {
        test: /\.[jt]sx?$/,
        use: [
          {
            loader: 'ts-loader',
            options: {
              getCustomTransformers: () => ({
                before: [ReactRefreshTypeScript()],
              }),
            },
          },
        ],
      },
      {
        test: /\.s?(c|a)ss$/,
        use: [
          'style-loader',
          {
            loader: 'css-loader',
            options: {
              modules: true,
              sourceMap: true,
              importLoaders: 1,
            },
          },
          'sass-loader',
        ],
        include: /\.module\.s?(c|a)ss$/,
      },
      {
        test: /\.s?css$/,
        use: ['style-loader', 'css-loader', 'sass-loader'],
        exclude: /\.module\.s?(c|a)ss$/,
      },
      // Fonts
      {
        test: /\.(woff|woff2|eot|ttf|otf)$/i,
        type: 'asset/resource',
      },
      // Images
      {
        test: /\.(png|jpg|jpeg|gif)$/i,
        type: 'asset/resource',
      },
      // SVG
      {
        test: /\.svg$/,
        use: [
          {
            loader: '@svgr/webpack',
            options: {
              prettier: false,
              svgo: false,
              svgoConfig: {
                plugins: [{ removeViewBox: false }],
              },
              titleProp: true,
              ref: true,
            },
          },
          'file-loader',
        ],
      },
    ],
  },
  plugins: [
    new webpack.NoEmitOnErrorsPlugin(),

    /**
     * Create global constants which can be configured at compile time.
     *
     * Useful for allowing different behaviour between development builds and
     * release builds
     *
     * NODE_ENV should be production so that modules do not perform certain
     * development checks
     *
     * By default, use 'development' as NODE_ENV. This can be overriden with
     * 'staging', for example, by changing the ENV variables in the npm scripts
     */
    new webpack.EnvironmentPlugin({
      NODE_ENV: 'development',
      KUDIUM_DUMMY: '',
    }),

    new webpack.LoaderOptionsPlugin({
      debug: true,
    }),

    // Keep compile diagnostics in Webpack's overlay and runtime errors in the
    // console / RenderErrorBoundary, without a second React Refresh overlay.
    new ReactRefreshWebpackPlugin({ overlay: false }),

    new HtmlWebpackPlugin({
      filename: path.join('index.html'),
      template: path.join(webpackPaths.srcRendererPath, 'index.ejs'),
      minify: {
        collapseWhitespace: true,
        removeAttributeQuotes: true,
        removeComments: true,
      },
      isBrowser: false,
      env: process.env.NODE_ENV,
      isDevelopment: process.env.NODE_ENV !== 'production',
      nodeModules: webpackPaths.appNodeModulesPath,
    }),
  ],

  node: {
    __dirname: false,
    __filename: false,
  },

  devServer: {
    port,
    compress: true,
    hot: true,
    client: {
      overlay: {
        // Webpack Dev Server reconstructs function filters with new Function.
        // A static flag preserves our CSP and avoids covering native page views
        // with ResizeObserver warnings. Runtime errors remain in the console
        // and the renderer's error boundary; compile errors still use the overlay.
        runtimeErrors: false,
      },
    },
    headers: { 'Access-Control-Allow-Origin': '*' },
    static: {
      publicPath: '/',
    },
    historyApiFallback: true,
    // Preview the actual working start page instead of the deployed website.
    // This is development-only; released browsers retain the hosted page.
    setupMiddlewares(middlewares) {
      const assets = path.resolve(__dirname, '../../../web/public');
      const source = path.resolve(__dirname, '../../../web/src/new-tab.ts');
      let cachedPage: { modified: number; render: () => string } | undefined;
      middlewares.unshift({
        name: 'kudium-start-page', path: '/kudium-new-tab',
        middleware: (_request, response) => {
          const modified = fs.statSync(source).mtimeMs;
          if (cachedPage?.modified !== modified) {
            // The web package is ESM, while the desktop dev runner is CommonJS.
            // Bundle its trusted local template without changing either package.
            const result = buildSync({ entryPoints: [source], bundle: true, platform: 'node', format: 'cjs', write: false });
            const template = { exports: {} as { newTabPage?: () => string } };
            new Function('module', result.outputFiles[0].text)(template);
            cachedPage = { modified, render: template.exports.newTabPage! };
          }
          response.setHeader('Cache-Control', 'no-store');
          response.type('html').send(cachedPage.render());
        },
      });
      for (const extension of ['css', 'js']) middlewares.unshift({
        name: `kudium-start-page-${extension}`, path: `/assets/new-tab.${extension}`,
        middleware: (_request, response) => {
          response.setHeader('Cache-Control', 'no-store');
          response.type(extension === 'css' ? 'text/css' : 'application/javascript')
            .send(fs.readFileSync(path.join(assets, `new-tab.${extension}`), 'utf8'));
        },
      });
      return middlewares;
    },
  },
};

export default mergeWithRules({
  module: {
    rules: {
      test: 'match',
      use: {
        loader: 'match',
        options: 'merge',
      },
    },
  },
})(baseConfig, configuration);
