/* The InDesign package (IDML), Books batch 2, C (docs/bookstudio/BATCH2-PLAN.md). The export screen uses
   exportIdmlPackage and estimateIdmlPackageBytes; functions/lib/books-idml.test.js bundles this file and reaches the
   rest through it. */
export { chartPdfViaEngine, estimateIdmlPackageBytes, exportIdmlPackage, idmlFramesOf, setIdmlEnvironment, type IdmlEnvironment, type IdmlExportOptions, type IdmlExportResult } from './exportIdml';
export { buildBookIdml, masterShare, unchangedMasterCopy } from './book';
export { buildCoverIdml, coverInputOf, type IdmlCoverInput } from './cover';
export { boxFromTransform, frameTransform, pageOriginPt, pageTransform, type Matrix } from './geometry';
export { chartKey, jpegAt72ppi, makePhotoLink, photoKey, pngAt72ppi, printUrlOf } from './links';
export { LARGE_PACKAGE_BYTES, pagesWords, readmeText, readmeWarnings } from './readme';
export { bindingLocationOf, framesOfSpread, planIdmlSpreads, sideOf } from './spreadItems';
export { baselineInLineMm, plainOfStoryXml, storyParagraphs, storySource } from './story';
export { inDesignFontStyle, lookOf, nearestWeight, postScriptGuess, roleOf, weightOfStyle } from './typeStyles';
export { IDML_MIMETYPE } from './writer';
export { crc32, idmlZip, storedZip } from './zip';
export { DOM_VERSION, PT_PER_MM, num, pt } from './xml';
