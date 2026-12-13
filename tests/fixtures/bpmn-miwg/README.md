# BPMN MIWG test suite: SAP Signavio exports (test fixtures)

These files come unchanged from the [BPMN Model Interchange Working Group test suite](https://github.com/bpmn-miwg/bpmn-miwg-test-suite).
They were read at commit `4d7d9ffd33387613bf865d791c84c0c67ced03a3` (2026-12-07). The folder
`SAP Signavio Process Manager 19.9.0/` last changed in commit `621a83d7`. The git blob hashes match upstream.
Licence: Creative Commons Attribution 3.0 Unported. See `LICENSE.txt` in this folder.

- `signavio-19.9.0/A.1.0-export.bpmn`, `B.2.0-export.bpmn`, `C.1.0-export.bpmn` are the reference models
  A.1.0, B.2.0 and C.1.0 as SAP Signavio Process Manager 19.9.0 exported them for the MIWG. They use BPMN as the
  default namespace, `sid-` ids and `signavio:signavioMetaData` extensions. B.2.0 covers the whole BPMN
  attribute set, and B.2.0 and C.1.0 hold inclusive and event-based gateways.

Only `tests/bpmn-signavio-miwg.spec.ts` uses them. They are never served and never bundled. They are a tool's real
output, so they can be read as evidence of what such a file looks like. They are not a statement about any
current Signavio release.
