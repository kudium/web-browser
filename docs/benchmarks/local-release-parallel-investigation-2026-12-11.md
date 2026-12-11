# Local Mac release parallelism investigation

This is a source and retained-artifact investigation, not a concurrent signed-build benchmark. No release was created, uploaded, modified or published during this investigation.

## Conclusion

Two isolated architecture jobs are feasible. Running the current two Electron Builder commands concurrently against the same checkout is unsafe. The recommended design keeps one stable publication after both targets pass, prepares common JavaScript and universal helpers once, and gives each architecture an independent dependency tree and build directory.

The machine inspected is a MacBookPro18,2 with 64 GiB RAM and 10 logical CPUs. Available filesystem space was approximately 5.7 GiB. Memory is promising for two packaging jobs, but available disk space is insufficient headroom for a reliable experiment with extra dependency trees, signed apps, temporary extraction directories, notarization archives and installers. A practical starting reserve is 20 GiB free; this is a conservative operating recommendation, not a measured peak requirement. Measure actual peak disk and memory before enabling parallel builds by default.

## Current critical path

The v1.0.45 stage log records 491.9 seconds for ARM application packaging, signing and Apple submission, followed by 442.8 seconds for Intel. These combined stages do not establish how much time belongs to signing or uploading. ARM and Intel installer creation subsequently took 68.0 and 68.8 seconds. Final Apple acceptance/stapling commands took 7.2 and 7.3 seconds. Apple's review already overlaps Intel preparation because the ARM submission happens in its `afterSign` hook.

Do not infer a guaranteed parallel speedup from these durations. Concurrent jobs share disk bandwidth, CPU, Keychain signing services and the same network connection for Apple's archive uploads. Independent signing is supported by separate app paths, but uploading two large archives concurrently may reduce the benefit.

## Shared-state conflict

`scripts/local-release.mjs` passes the same browser checkout to both architecture commands. `electron-builder.web.cjs` inherits `directories.app = release/app`, and Electron Builder invokes `@electron/rebuild` with that application path. The native rebuilder writes into the module's `build/Release` directory and stores architecture/ABI metadata in `.forge-meta` there. Both jobs would rewrite the same `node-pty` build output before it is copied into the app.

Separate `directories.output` paths only isolate final apps and installers. They do not isolate dependency rebuilding. Symlinking the same `node_modules`, or using hard links for mutable build files, would preserve the conflict. Independent copies or APFS copy-on-write clones are suitable; validate target-native dependency installation in each copy.

The password authentication, Apple AI and gesture helpers are universal binaries created during the common build. They can be prepared once and copied into each architecture job, preserving their existing cache verification and final signing. Neither job should rebuild these helpers into a shared assets directory.

## Retained-artifact findings

ZIP central directories show approximately 563.5 MiB of ARM app content and 570.4 MiB of Intel app content. Each includes a 257.3 MiB `app.asar`. Inspecting the ARM ASAR header found 23,261 files, including production source maps and complete dependency trees. The existing packaged-dependency verifier extracts the whole ASAR into a disposable directory. This contributes filesystem work and peak disk use; its elapsed contribution is not separately measured.

The archive includes dependency groups such as PDF.js, Lucide and OpenUI devtools. Some are already represented in Webpack output, but that alone does not prove their on-disk copies are unnecessary. Audit dynamic imports, external dependencies, licenses, PDF assets and debugging needs before excluding files. Source-map removal could reduce size, with a corresponding debugging tradeoff. Do not drop runtime dependencies or validation to obtain a smaller installer.

`lipo -archs` on binaries extracted into a disposable directory confirmed:

- ARM `node-pty/pty.node`: `arm64`.
- Intel `node-pty/pty.node`: `x86_64`.
- Both installers' `@napi-rs/canvas-darwin-arm64/skia.darwin-arm64.node`: `arm64`.

The Intel installer therefore contains the host ARM optional canvas package rather than a target-native counterpart. This package is an optional PDF.js dependency used by Node PDF canvas support. It does not establish that all PDF text extraction fails, because PDF.js has fallback paths. Correct target-native dependency selection and extend native architecture verification before enabling parallel packaging. Do not change the signed or published v1.0.45 assets; corrections belong in a new release.

## Proposed implementation and acceptance

1. Add separate timing boundaries for native preparation, app copying/ASAR creation, packaged-dependency validation, signing, notarization archive creation, Apple upload, Apple review, and installer creation. Keep credentials out of timing records.
2. Validate common source, build JavaScript and universal helpers once, and prepare separate ARM/Intel working directories with independent native dependencies. Verify that all required native binaries support their target architecture.
3. Execute at most two independent packaging jobs. Keep separate logs and app paths. Allow completed jobs to finalize their accepted app while the other is still working. Preserve each signature, hardened runtime, notarization, ZIP/DMG, updater metadata and checksum gate.
4. Compare sequential and parallel runs of the same commit with warm caches and no publication. Record total time, phase durations, peak resident memory, swap growth, free-disk low-water mark and upload rate. If parallel jobs compete for the upload connection, serialize Apple uploads while overlapping local work.
5. Retain both architecture checks before source/tag push and stable publication. On a failed job, settle or cancel its sibling and retain diagnostics; never publish a partial release accidentally. Keep publication retries limited to complete verified builds.

## Earlier ARM availability

The backend already indexes releases by version/platform/architecture/channel and exposes independent architecture feeds. Its manifest endpoint accepts one or more targets, so this is not primarily a database redesign.

The current local release gate and `validateManifests(..., 'macos')` require both targets. GitHub publication policy also prohibits adding assets after a release is published, while backend GitHub validation requires the exact version tag. Consequently, ARM-first public availability needs a deliberate change to release completeness and asset policy, or architecture-specific GitHub releases with corresponding tag/validation changes. Uploading ARM files first into the existing draft does not make them publicly available.

Uploading ARM into a draft while Intel finishes could overlap work, but currently the version tag cannot be pushed until both builds pass. Changing that ordering would need explicit incomplete-build recovery and publication gates. The preferred first step is isolated parallel preparation with the existing complete-release policy, followed by measurement before deciding whether independent ARM publication is necessary.


## Implementation and verification update

The pipeline now has independent architecture source copies and target-specific dependency installation, bounded two-worker execution, cancellation of failed workers and sibling subprocesses, separate logs and detailed phase timings. Target-native PDF canvas verification runs before signing and against the final ZIP/DMG. Both verified targets remain required before source/tag push or publication.

Parallel mode is opt-in with `KUDIUM_RELEASE_ARCH_CONCURRENCY=2`, requiring at least 20 GiB free disk and 16 GiB RAM. The default remains one isolated job at a time until a signed production benchmark establishes a dependable benefit. Preparation requires at least 8 GiB free disk, and explicit parallel requests never bypass the resource checks.

The release-tool suite passed 52 tests. Tests cover isolated copies, target-native package checks, cancellation of sibling and failed-worker subprocesses, resource guards, timing-hook order, signing metadata, notarization records, and upload/publication/feed protections. Real unsigned ARM and Intel Electron fixture apps also passed native canvas and terminal verification. These are packaging checks, not full browser runtime acceptance or signed-release validation.

The warmed fixture in `apps/browser/release/local-architecture-benchmark-1797027544965/benchmark.json` recorded one sequential run at 18.522 seconds and one parallel run at 17.199 seconds. The next fixture, which verifies the corrected native/runtime timing hooks, is retained in `apps/browser/release/local-architecture-benchmark-1797027743354/`. Its parallel run was dramatically slower, with most elapsed time in dependency installation. Mac power logs show repeated sleep/dark-wake activity during that run, so it is unsuitable as a speed comparison. Both fixtures completed correctness checks. One sample per mode is insufficient to establish production performance even without sleep.

A full signed comparison remains outstanding because current free disk space is below the release preparation minimum. Run it with adequate free disk, the lid open and power connected, using identical source and warm caches. No production release was created or changed during this work.


## Guarded retry

The idle-sleep-guarded retry completed three warmed repetitions per mode with mixed execution order. Power-log verification found no sleep events. Both architectures passed native canvas and terminal checks in every run. Median elapsed time was 15.807 seconds sequentially and 9.877 seconds concurrently. This supports a gain for the unsigned minimal fixture, not a forecast for production signing or uploads. Full measurements are retained in `apps/browser/release/local-architecture-benchmark-1797032640477/benchmark.json`.

Current free disk was about 5 GiB. This was sufficient for the fixture, which deletes its disposable apps and dependency copies after each repetition. The 8 GiB and 20 GiB production preparation guards remain conservative reserves, not measured minimum requirements. The full production peak is still unmeasured; dependency/source staging, app copies, notarization archives, installers and temporary verification directories can overlap. Refine these guards only after measuring the full production pipeline, rather than interpreting fixture usage as proof that a production release fits.
