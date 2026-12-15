const { build } = require('../../package.json');
const {
  electronDist,
  baseVersion,
  afterExtract,
} = require('../scripts/browser-runtime.cjs');
module.exports = {
  ...build,
  electronVersion: baseVersion,
  electronDist,
  afterExtract,
  afterPack: async (context) => {
    await require('../scripts/check-packaged-dependencies.cjs').default(
      context,
    );
    await require('../scripts/drm-signing.cjs').afterPack(context);
  },
};
