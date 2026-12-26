import * as THREE from 'three';

const MARK = '// eventmaster: lampes allégées';

/**
 * Calcul de la lumière sur les matériaux, refait pour chaque pixel et chaque lampe.
 * - La correction de reflets multiples de three (deux lectures de texture par lampe, écart à peine
 *   visible) est retirée, et une lampe hors de portée ne coûte plus rien.
 * - Seules la lumière principale et celles qui portent des ombres gardent leur reflet exact ; les
 *   autres ont un reflet approché, sans lecture de texture.
 * - Écran tactile (`light`) : le velours et le vernis n'ajoutent plus un second calcul par lampe.
 */
export function lightenShading(chunks: Record<string, string>, light: boolean): Record<string, string> {
  if (chunks.lights_fragment_begin.includes(MARK)) return chunks;

  const physical = `${chunks.lights_physical_pars_fragment.replace(
    'irradiance * BRDF_GGX_Multiscatter(',
    'irradiance * BRDF_GGX(',
  )}
#define RE_Direct_Secondary RE_Direct_Quick

float quickShine( const in vec3 normal, const in vec3 halfDir, const in float dotNL, const in float dotNV, const in float roughness ) {
	float dotNH = saturate( dot( normal, halfDir ) );
	float a = pow2( roughness );
	float a2 = a * a;
	float d = dotNH * dotNH * ( a2 - 1.0 ) + 1.0;
	return a2 / ( d * d ) * 0.5 / max( mix( 2.0 * dotNL * dotNV, dotNL + dotNV, a ), EPSILON );
}

void RE_Direct_Quick( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 light = directLight.color * RECIPROCAL_PI;
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 halfDir = normalize( directLight.direction + geometryViewDir );
	float dotVH = saturate( dot( geometryViewDir, halfDir ) );
	#ifdef USE_CLEARCOAT
		float dotNLcc = saturate( dot( geometryClearcoatNormal, directLight.direction ) );
		clearcoatSpecularDirect += dotNLcc * light * F_Schlick( material.clearcoatF0, material.clearcoatF90, dotVH )
			* quickShine( geometryClearcoatNormal, halfDir, dotNLcc, saturate( dot( geometryClearcoatNormal, geometryViewDir ) ), material.clearcoatRoughness );
	#endif
	reflectedLight.directSpecular += dotNL * light * F_Schlick( material.specularColorBlended, material.specularF90, dotVH )
		* quickShine( geometryNormal, halfDir, dotNL, saturate( dot( geometryNormal, geometryViewDir ) ), material.roughness );
	reflectedLight.directDiffuse += dotNL * light * material.diffuseContribution;
}
`;

  const call = /RE_Direct\( directLight,([^;]+)\);/g;
  let n = 0;
  // Dans l'ordre : lampes ponctuelles, projecteurs, lumières directionnelles.
  const begin = `${MARK}
#ifndef RE_Direct_Secondary
	#define RE_Direct_Secondary RE_Direct
#endif
${chunks.lights_fragment_begin.replace(call, (_, args: string) => {
    n += 1;
    const main = `if ( directLight.visible ) { RE_Direct( directLight,${args}); }`;
    const secondary = `if ( directLight.visible ) { RE_Direct_Secondary( directLight,${args}); }`;
    const isMain = n === 2 ? 'NUM_SPOT_LIGHT_SHADOWS > 0 && UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS' : 'UNROLLED_LOOP_INDEX == 0';
    return n === 1 ? secondary : `#if ${isMain}\n\t\t${main}\n\t\t#else\n\t\t${secondary}\n\t\t#endif`;
  })}`;

  return {
    ...chunks,
    lights_physical_pars_fragment: physical,
    lights_fragment_begin: begin,
    // Premier morceau lu après la déclaration des réglages du matériau.
    ...(light ? { common: `#undef USE_SHEEN\n#undef USE_CLEARCOAT\n${chunks.common}` } : null),
  };
}

/** À appeler avant la création des matériaux ; sans effet au-delà du premier appel. */
export function installLightShading() {
  const light = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  Object.assign(THREE.ShaderChunk, lightenShading(THREE.ShaderChunk as unknown as Record<string, string>, light));
}
