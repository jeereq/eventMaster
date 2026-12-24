import * as THREE from 'three';

const MARK = '// eventmaster: pixels invalides';

/**
 * Remplace par du noir les pixels « non numériques » que produisent certaines facettes vues par la
 * tranche (pampilles de cristal à facettes plates), et borne les éclats extrêmes. Un seul de ces
 * pixels suffit à noircir toute l’image dès qu’un flou passe dessus (halo, reflet du sol).
 */
export function guardFragmentOutput(chunk: string): string {
  if (chunk.includes(MARK)) return chunk;
  return `${chunk}
${MARK}
if ( any( isnan( gl_FragColor ) ) || any( isinf( gl_FragColor ) ) ) gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 );
gl_FragColor.rgb = min( gl_FragColor.rgb, vec3( 64.0 ) );
`;
}

/** À appeler avant la création des matériaux ; sans effet au-delà du premier appel. */
export function installShaderGuard() {
  THREE.ShaderChunk.opaque_fragment = guardFragmentOutput(THREE.ShaderChunk.opaque_fragment);
}
