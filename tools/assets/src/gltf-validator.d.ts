/** The package has no types. Only what is used is declared. */
declare module 'gltf-validator' {
  interface ValidationReport {
    issues: {
      messages: {
        code: string;
        message: string;
        /** 0 error, 1 warning, 2 information, 3 hint. */
        severity: number;
        pointer?: string;
      }[];
    };
    info: {
      resources?: { pointer: string; image?: { width: number; height: number } }[];
    };
  }

  export function version(): string;

  export function validateBytes(
    data: Uint8Array,
    options: { format: 'glb'; writeTimestamp: boolean; maxIssues: number },
  ): Promise<ValidationReport>;
}
