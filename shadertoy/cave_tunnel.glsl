// "Organic holes with math" — gyroid-fractal tunnel, Shadertoy version.
// Paste into https://www.shadertoy.com/new (Image tab).
//
// Core idea from the video:
//   d = 1. - length(P.xy);                       // the bare shaft (inside of a cylinder)
//   for (a = 2.; a < 6e2; a += a) {              // fractal layers, scale doubles each pass
//       Q = P * a;  Q.xz *= r(a);                // scale + rotate each layer (hides repetition)
//       d -= abs(dot(sin(Q), Q-Q+1.)) / (a*3.);  // cheap gyroid-ish noise eats into the wall
//   }
// "Q-Q+1." is just a golfed vec3(1). dot(sin(Q), vec3(1)) is the short form of the
// gyroid dot(sin(p), cos(p.zyx)).
//
// Change VARIANT to see the other rock types from the video.

#define VARIANT 0
// 0 = classic gyroid rock        d -= abs(dot(sin(Q),1))/(a*3)
// 1 = carved / eroded            mix(smoothstep version, classic, .6)
// 2 = alternating sign, *2       d += s*abs(dot(sin(Q)*2,1))/(a*3); s = -s
// 3 = "badlands"                 d += s*abs(dot(smoothstep(0,.3,sin(Q)),1))/(a*4); s = -s

#define WATER 1        // colour everything below a height like murky water (video frame ~126)

// Rotation in golfed form: mat2(cos(a + vec4(0,33,11,0))). 33 and 11 rad are almost
// exactly +pi/2 and -pi/2 (mod 2pi), so this is a rotation matrix with fewer characters.
mat2 r(float a) { return mat2(cos(a + vec4(0, 33, 11, 0))); }

// Wobble the tunnel so it isn't a straight pipe
vec2 path(float z) { return vec2(sin(z * .31) * .6, cos(z * .23) * .5); }

float map(vec3 P)
{
    P.xy -= path(P.z);
    float d = 1. - length(P.xy);             // shaft
    float s = -1.;
    for (float a = 2.; a < 6e2; a += a) {
        vec3 Q = P * a;
        Q.xz *= r(a);
        vec3 S = sin(Q);
#if VARIANT == 0
        d -= abs(dot(S, vec3(1))) / (a * 3.);
#elif VARIANT == 1
        d += mix(s * abs(dot(smoothstep(0., .1, S), vec3(1))) / (a * 4.),
                 -abs(dot(S, vec3(1))) / (a * 3.), .6);
#elif VARIANT == 2
        d += s * abs(dot(S * 2., vec3(1))) / (a * 3.);
        s = -s;
#else
        d += s * abs(dot(smoothstep(0., .3, S), vec3(1))) / (a * 4.);
        s = -s;
#endif
    }
    return d;
}

vec3 normal(vec3 p, float t)
{
    vec2 e = vec2(1, -1) * (.0005 + t * .001);
    return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) +
                     e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
}

void mainImage(out vec4 O, vec2 I)
{
    vec2 uv = (I - .5 * iResolution.xy) / iResolution.y;
    float z = iTime * .6;

    vec3 ro = vec3(path(z), z);
    vec3 ta = vec3(path(z + .5), z + .5);
    vec3 f = normalize(ta - ro), rt = normalize(cross(vec3(0, 1, 0), f)), up = cross(f, rt);
    vec3 rd = normalize(uv.x * rt + uv.y * up + 1.2 * f);

    // Ray march. Step is scaled down because the fractal noise makes the field
    // "steeper" than a true distance (that's where the artifacts in the video come from).
    float t = .01, d;
    for (int i = 0; i < 160; i++) {
        d = map(ro + rd * t);
        if (abs(d) < .0005 * t || t > 12.) break;
        t += d * .5;
    }

    vec3 p = ro + rd * t, n = normal(p, t);

    // Headlamp lighting + cheap AO from the SDF itself
    float lamp = max(dot(n, -rd), 0.);
    float ao = clamp(map(p + n * .05) / .05, 0., 1.) * .5 + .5;
    vec3 alb = vec3(.85);
#if WATER
    float h = -.55;                                 // "water" height relative to path
    float py = p.y - path(p.z).y;
    if (py < h) alb *= .4 + .6 * cos(vec3(1, 2, 3) * .5 - py * 3. + 2.7);
#endif
    vec3 col = alb * lamp * ao;
    col *= exp(-t * .35);                           // darkness swallows the distance

    O = vec4(pow(col, vec3(.4545)), 1);
}
