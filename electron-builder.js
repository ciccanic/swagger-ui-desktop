'use strict';

const { getPackageVersion } = require('./scripts/package-version');

const packageVersion = getPackageVersion();
console.log(`[version] Package version: ${packageVersion}`);

module.exports = {
  appId: 'com.swaggerui.desktop',
  productName: 'Swagger UI Desktop',
  artifactName: 'swagger-ui-desktop-${version}-${arch}.${ext}',
  directories: {
    output: 'dist',
    buildResources: 'build',
  },
  files: [
    'src/**/*',
    'assets/**/*',
    'build/icon.png',
    'package.json',
  ],
  extraMetadata: {
    version: packageVersion,
  },
  linux: {
    target: [
      'deb',
      'rpm',
      'AppImage',
      'snap',
    ],
    executableName: 'swagger-ui-desktop',
    icon: 'icons',
    syncDesktopName: true,
    category: 'Development',
    mimeTypes: ['application/yaml', 'application/json'],
    maintainer: 'Swagger UI Desktop Contributors <maintainers@swagger-ui-desktop.local>',
    synopsis: 'Swagger UI come applicazione desktop',
    description: 'Swagger UI Desktop permette di consultare e provare API OpenAPI/Swagger da file locali o URL, con Swagger UI integrato e funzionante anche offline.',
  },
  snap: {
    grade: 'stable',
    confinement: 'strict',
    summary: 'Swagger UI come applicazione desktop',
    description: 'Swagger UI Desktop permette di consultare e provare API OpenAPI/Swagger da file locali o URL, con Swagger UI integrato e funzionante anche offline.',
  },
};
