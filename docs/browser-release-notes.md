Reliable private file transfer and usable linked projects for external AI.

- Existing stage_upload gains one-call transfer, status/resume, precise Base64 errors and safe identical chunk retries. Whole Base64 files up to 512 KiB and supported authorized file references up to 64 MiB are verified before upload_files attachment.
- Fix the MCP validation mismatch that rejected advertised nested project_files and project_scripts requests. Project files retain atomic writes and stale-version conflicts, gain larger text ranges and metadata, and protect sensitive files and destructive operations.
- Discover approved project commands from package scripts and lockfiles. Run exact commands with structured stdout/stderr, exit status, deadlines and process-tree cancellation. Sensitive commands always require local review.
- Development previews detect the actual loopback port, verify reachability and open through the existing group tab model. Session closure and Stop clean up owned processes.
- Existing DOM, iframe, native input, screenshot, upload, dialog and download tools remain available.

Migration: refresh MCP tool discovery after updating. External ChatGPT paths and file IDs are not Mac paths; supply bytes or a supported authorized file reference. Exact discovered terminal commands remain accepted, while arbitrary commands are rejected with registry guidance. User-authored shell scripts require explicit local review. Closed-session upload IDs must be recreated.

Versions 1.0.18 and 1.0.19 require one manual installation of 1.0.20 or later to restore update checks.
