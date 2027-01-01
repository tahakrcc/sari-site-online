export async function obtainAdminAuthVerification(): Promise<{authNonce: string; authProof: string}> {
  throw new Error('Ödev ortamında harici doğrulama kapalı.');
}
