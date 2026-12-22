// High Water light baker: a small CPU path tracer.
// Bounced sun and sky light for the buildings (light map), for the ground (one texel a metre) and for the air (lists of probe points).
// Direct sun is left out: the game draws it live.
//
// build: g++ -O3 -march=native -std=c++17 -pthread baker.cpp -o baker
// usage: baker <in_dir> <out_dir> [what: lm,ground,probes] [lm_spp] [ground_spp] [probe_spp]
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cmath>
#include <cstring>
#include <vector>
#include <string>
#include <thread>
#include <atomic>
#include <algorithm>
#include <fstream>
#include <sstream>
#include <chrono>

struct V3 {
  float x, y, z;
  V3() : x(0), y(0), z(0) {}
  V3(float a, float b, float c) : x(a), y(b), z(c) {}
  V3 operator+(const V3& o) const { return {x + o.x, y + o.y, z + o.z}; }
  V3 operator-(const V3& o) const { return {x - o.x, y - o.y, z - o.z}; }
  V3 operator*(float s) const { return {x * s, y * s, z * s}; }
  V3 operator*(const V3& o) const { return {x * o.x, y * o.y, z * o.z}; }
  V3& operator+=(const V3& o) { x += o.x; y += o.y; z += o.z; return *this; }
  float operator[](int i) const { return i == 0 ? x : (i == 1 ? y : z); }
};
static inline float dot(const V3& a, const V3& b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V3 cross(const V3& a, const V3& b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static inline float len(const V3& a) { return std::sqrt(dot(a, a)); }
static inline V3 norm(const V3& a) { float l = len(a); return l > 0 ? a * (1.0f / l) : V3(0, 1, 0); }
static inline V3 vmin(const V3& a, const V3& b) { return {std::min(a.x, b.x), std::min(a.y, b.y), std::min(a.z, b.z)}; }
static inline V3 vmax(const V3& a, const V3& b) { return {std::max(a.x, b.x), std::max(a.y, b.y), std::max(a.z, b.z)}; }

struct Tri {
  V3 p0, p1, p2, n0, n1, n2, gn, alb, emit;
  float uv[6];
  int flags;
};
enum { F_LM = 1, F_TWO = 2, F_EMIT = 4, F_SOLID = 8, F_LEAF = 16 }; // solid: closed prop, light passes neither way but probes inside are void

// ------------------------------------------------------------- RNG
struct Rng {
  uint64_t s;
  explicit Rng(uint64_t seed) : s(seed * 6364136223846793005ULL + 1442695040888963407ULL) {}
  inline uint32_t u() { uint64_t o = s; s = o * 6364136223846793005ULL + 1442695040888963407ULL; uint32_t x = (uint32_t)(((o >> 18u) ^ o) >> 27u); uint32_t r = (uint32_t)(o >> 59u); return (x >> r) | (x << ((-r) & 31)); }
  inline float f() { return (u() >> 8) * (1.0f / 16777216.0f); }
};

// ------------------------------------------------------------- BVH
struct Node { V3 bmin, bmax; int left; int count; }; // leaf if count>0: left = first prim
struct BVH {
  std::vector<Node> nodes; std::vector<int> idx; const std::vector<Tri>* tris;
  std::vector<V3> cmin, cmax, cen;
  void build(const std::vector<Tri>& T) {
    tris = &T; int n = (int)T.size();
    idx.resize(n); cmin.resize(n); cmax.resize(n); cen.resize(n);
    for (int i = 0; i < n; i++) {
      idx[i] = i; cmin[i] = vmin(T[i].p0, vmin(T[i].p1, T[i].p2)); cmax[i] = vmax(T[i].p0, vmax(T[i].p1, T[i].p2));
      cen[i] = (cmin[i] + cmax[i]) * 0.5f;
    }
    nodes.reserve(n * 2);
    nodes.push_back(Node());
    split(0, 0, n);
  }
  static float area(const V3& a, const V3& b) { V3 d = b - a; return 2 * (d.x * d.y + d.y * d.z + d.z * d.x); }
  void split(int ni, int first, int count) {
    V3 bmin(1e30f, 1e30f, 1e30f), bmax(-1e30f, -1e30f, -1e30f), cmn = bmin, cmx = bmax;
    for (int i = first; i < first + count; i++) { int t = idx[i]; bmin = vmin(bmin, cmin[t]); bmax = vmax(bmax, cmax[t]); cmn = vmin(cmn, cen[t]); cmx = vmax(cmx, cen[t]); }
    nodes[ni].bmin = bmin; nodes[ni].bmax = bmax;
    if (count <= 4) { nodes[ni].left = first; nodes[ni].count = count; return; }
    const int NB = 16;
    float best = 1e30f; int bestAxis = -1, bestSplit = -1;
    for (int ax = 0; ax < 3; ax++) {
      float lo = cmn[ax], hi = cmx[ax];
      if (hi - lo < 1e-6f) continue;
      struct Bin { V3 mn, mx; int c; } bins[NB];
      for (auto& b : bins) { b.mn = V3(1e30f, 1e30f, 1e30f); b.mx = V3(-1e30f, -1e30f, -1e30f); b.c = 0; }
      float sc = NB / (hi - lo);
      for (int i = first; i < first + count; i++) {
        int t = idx[i]; int b = std::min(NB - 1, (int)((cen[t][ax] - lo) * sc));
        bins[b].mn = vmin(bins[b].mn, cmin[t]); bins[b].mx = vmax(bins[b].mx, cmax[t]); bins[b].c++;
      }
      float la[NB], ra[NB]; int lc[NB], rc[NB];
      V3 mn(1e30f, 1e30f, 1e30f), mx(-1e30f, -1e30f, -1e30f); int c = 0;
      for (int i = 0; i < NB; i++) { mn = vmin(mn, bins[i].mn); mx = vmax(mx, bins[i].mx); c += bins[i].c; la[i] = c ? area(mn, mx) : 0; lc[i] = c; }
      mn = V3(1e30f, 1e30f, 1e30f); mx = V3(-1e30f, -1e30f, -1e30f); c = 0;
      for (int i = NB - 1; i >= 0; i--) { mn = vmin(mn, bins[i].mn); mx = vmax(mx, bins[i].mx); c += bins[i].c; ra[i] = c ? area(mn, mx) : 0; rc[i] = c; }
      for (int i = 0; i < NB - 1; i++) {
        if (!lc[i] || !rc[i + 1]) continue;
        float cost = la[i] * lc[i] + ra[i + 1] * rc[i + 1];
        if (cost < best) { best = cost; bestAxis = ax; bestSplit = i; }
      }
    }
    float leafCost = area(bmin, bmax) * count;
    if (bestAxis < 0 || (best > leafCost && count <= 12)) { nodes[ni].left = first; nodes[ni].count = count; return; }
    float lo = cmn[bestAxis], hi = cmx[bestAxis], sc = NB / (hi - lo);
    int* beg = &idx[first]; int* end = beg + count;
    int* mid = std::partition(beg, end, [&](int t) { return std::min(NB - 1, (int)((cen[t][bestAxis] - lo) * sc)) <= bestSplit; });
    int lcnt = (int)(mid - beg);
    if (lcnt == 0 || lcnt == count) { lcnt = count / 2; std::nth_element(beg, beg + lcnt, end, [&](int a, int b) { return cen[a][bestAxis] < cen[b][bestAxis]; }); }
    int l = (int)nodes.size(); nodes.push_back(Node()); nodes.push_back(Node());
    nodes[ni].left = l; nodes[ni].count = 0;
    split(l, first, lcnt);
    split(l + 1, first + lcnt, count - lcnt);
  }
  static inline bool slab(const Node& n, const V3& o, const V3& inv, float tmax, float& tnear) {
    float tx1 = (n.bmin.x - o.x) * inv.x, tx2 = (n.bmax.x - o.x) * inv.x;
    float tmin = std::min(tx1, tx2), tm = std::max(tx1, tx2);
    float ty1 = (n.bmin.y - o.y) * inv.y, ty2 = (n.bmax.y - o.y) * inv.y;
    tmin = std::max(tmin, std::min(ty1, ty2)); tm = std::min(tm, std::max(ty1, ty2));
    float tz1 = (n.bmin.z - o.z) * inv.z, tz2 = (n.bmax.z - o.z) * inv.z;
    tmin = std::max(tmin, std::min(tz1, tz2)); tm = std::min(tm, std::max(tz1, tz2));
    tnear = tmin;
    return tm >= std::max(tmin, 0.0f) && tmin < tmax;
  }
  static inline bool triHit(const Tri& t, const V3& o, const V3& d, float& tt, float& u, float& v) {
    V3 e1 = t.p1 - t.p0, e2 = t.p2 - t.p0;
    V3 p = cross(d, e2); float det = dot(e1, p);
    if (std::fabs(det) < 1e-12f) return false;
    float id = 1.0f / det; V3 s = o - t.p0;
    u = dot(s, p) * id; if (u < 0 || u > 1) return false;
    V3 q = cross(s, e1); v = dot(d, q) * id; if (v < 0 || u + v > 1) return false;
    tt = dot(e2, q) * id; return tt > 1e-4f;
  }
  // leaves are holes for about half of the rays
  static inline bool pass(int i, const V3& d) { uint32_t a, b; std::memcpy(&a, &d.x, 4); std::memcpy(&b, &d.z, 4); uint32_t h = (uint32_t)i * 2654435761u ^ a * 2246822519u ^ b * 3266489917u; h ^= h >> 15; h *= 2246822519u; h ^= h >> 13; return (h & 1023) < 560; }
  // nearest hit; returns tri index or -1
  int intersect(const V3& o, const V3& d, float tmax, float& tOut, float& uOut, float& vOut, bool any = false) const {
    V3 inv(1.0f / (std::fabs(d.x) > 1e-12f ? d.x : 1e-12f), 1.0f / (std::fabs(d.y) > 1e-12f ? d.y : 1e-12f), 1.0f / (std::fabs(d.z) > 1e-12f ? d.z : 1e-12f));
    int stack[64]; int sp = 0; stack[sp++] = 0;
    int best = -1; float bt = tmax;
    const std::vector<Tri>& T = *tris;
    while (sp) {
      const Node& n = nodes[stack[--sp]];
      float tn;
      if (!slab(n, o, inv, bt, tn)) continue;
      if (n.count) {
        for (int i = n.left; i < n.left + n.count; i++) {
          float tt, u, v;
          if (triHit(T[idx[i]], o, d, tt, u, v) && tt < bt && !((T[idx[i]].flags & F_LEAF) && pass(idx[i], d))) { bt = tt; best = idx[i]; uOut = u; vOut = v; if (any) { tOut = bt; return best; } }
        }
      } else {
        float t1, t2;
        const Node& a = nodes[n.left]; const Node& b = nodes[n.left + 1];
        bool ha = slab(a, o, inv, bt, t1), hb = slab(b, o, inv, bt, t2);
        if (ha && hb) { if (t1 < t2) { stack[sp++] = n.left + 1; stack[sp++] = n.left; } else { stack[sp++] = n.left; stack[sp++] = n.left + 1; } }
        else if (ha) stack[sp++] = n.left; else if (hb) stack[sp++] = n.left + 1;
      }
    }
    tOut = bt; return best;
  }
};

// ------------------------------------------------------------- scene
struct Scene {
  std::vector<Tri> tris; BVH bvh;
  int W = 0, H = 0;
  V3 sunDir, sunColor, ground; float sunIntensity;
  V3 pmin; float pstep; int pd[3];
  std::vector<float> skyMap; int SW = 128, SH = 32; float phi = 0, azimuth = 0, waterY = -1e9f, pool[4] = {0, 0, 0, 0}; // rows from zenith to horizon
  V3 sky(const V3& d) const {
    if (d.y < 0) return ground * 0.5f;
    float u = (std::atan2(d.z, d.x) - phi + azimuth) / 6.2831853f; u -= std::floor(u); float v = std::acos(std::min(1.0f, d.y)) / 1.5707963f;
    float fx = u * SW - 0.5f, fy = std::min(std::max(v * SH - 0.5f, 0.0f), SH - 1.001f); int x0 = (int)std::floor(fx), y0 = (int)fy; float tx = fx - x0, ty = fy - y0; V3 c(0, 0, 0);
    for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { const float* q = &skyMap[(size_t)((y0 + j) * SW + ((x0 + i) % SW + SW) % SW) * 3]; c += V3(q[0], q[1], q[2]) * ((i ? tx : 1 - tx) * (j ? ty : 1 - ty)); }
    return c;
  }
};

static void onb(const V3& n, V3& t, V3& b) {
  float s = n.z >= 0 ? 1.0f : -1.0f; float a = -1.0f / (s + n.z), bb = n.x * n.y * a;
  t = V3(1 + s * n.x * n.x * a, s * bb, -s * n.x); b = V3(bb, s + n.y * n.y * a, -n.y);
}
static inline V3 cosineDir(const V3& n, float u1, float u2) {
  float r = std::sqrt(u1), phi = 6.2831853f * u2;
  V3 t, b; onb(n, t, b);
  return norm(t * (r * std::cos(phi)) + b * (r * std::sin(phi)) + n * std::sqrt(std::max(0.0f, 1 - u1)));
}

// radiance arriving along ray (o,d). firstBack set when the first hit is a back face.
static V3 radiance(const Scene& S, V3 o, V3 d, Rng& rng, bool& firstBack, bool solidStops = false, int maxDepth = 5) {
  V3 L(0, 0, 0), thr(1, 1, 1);
  firstBack = false;
  for (int depth = 0; depth < maxDepth; depth++) {
    float t, u, v;
    int ti = S.bvh.intersect(o, d, 1e9f, t, u, v);
    if (ti < 0) { L += thr * S.sky(d); break; }
    const Tri& T = S.tris[ti];
    V3 gn = T.gn;
    bool front = dot(d, gn) < 0;
    if (!front) {
      if (depth == 0 && (T.flags & F_SOLID)) { firstBack = true; if (solidStops) return L; }
      if (T.flags & F_TWO) gn = gn * -1.0f;
      else { if (depth == 0) firstBack = true; break; }
    }
    V3 sn = norm(T.n0 * (1 - u - v) + T.n1 * u + T.n2 * v);
    if (dot(sn, gn) < 0) sn = sn * -1.0f;
    if ((T.flags & F_EMIT) && front) L += thr * T.emit;
    V3 p = o + d * t + gn * 2e-3f;
    // direct sun with slight angular jitter
    float ndl = dot(sn, S.sunDir);
    if (ndl > 0) {
      V3 jt, jb; onb(S.sunDir, jt, jb);
      float r = 0.008f * std::sqrt(rng.f()), a = 6.2831853f * rng.f();
      V3 sd = norm(S.sunDir + jt * (r * std::cos(a)) + jb * (r * std::sin(a)));
      float ts, us, vs;
      if (S.bvh.intersect(p, sd, 1e9f, ts, us, vs, true) < 0) L += thr * T.alb * S.sunColor * (S.sunIntensity * ndl);
    }
    thr = thr * T.alb; if (p.y < S.waterY && p.x > S.pool[0] && p.x < S.pool[1] && p.z > S.pool[2] && p.z < S.pool[3]) { float dw = S.waterY - p.y; thr = thr * V3(std::exp(-1.5f * dw), std::exp(-0.7f * dw), std::exp(-0.95f * dw)); }
    if (depth >= 2) {
      float pr = std::max(thr.x, std::max(thr.y, thr.z));
      if (pr < 0.02f || rng.f() > pr) break;
      thr = thr * (1.0f / pr);
    }
    if ((T.flags & F_LEAF) && rng.f() < 0.42f) { sn = sn * -1.0f; p = o + d * t - gn * 2e-3f; }
    d = cosineDir(sn, rng.f(), rng.f());
    o = p;
  }
  return L;
}

static bool readHeader(Scene& S, const std::string& fn, int& ntris) {
  std::ifstream f(fn); if (!f) return false;
  std::string k;
  while (f >> k) {
    if (k == "tris") f >> ntris;
    else if (k == "atlas") f >> S.W >> S.H;
    else if (k == "sunDir") f >> S.sunDir.x >> S.sunDir.y >> S.sunDir.z;
    else if (k == "sunColor") f >> S.sunColor.x >> S.sunColor.y >> S.sunColor.z;
    else if (k == "sunIntensity") f >> S.sunIntensity;
    else if (k == "phi") f >> S.phi >> S.azimuth;
    else if (k == "waterY") f >> S.waterY >> S.pool[0] >> S.pool[1] >> S.pool[2] >> S.pool[3];
    else if (k == "ground") f >> S.ground.x >> S.ground.y >> S.ground.z;
  }
  return true;
}

struct Texel { V3 p, n, gn; int tri; float q; };

template <class F> static void parallel(int n, F fn) {
  int nt = std::max(1u, std::thread::hardware_concurrency());
  std::atomic<int> next(0);
  std::vector<std::thread> th;
  for (int t = 0; t < nt; t++) th.emplace_back([&, t]() { int i; while ((i = next.fetch_add(1)) < n) fn(i, t); });
  for (auto& x : th) x.join();
}

int main(int argc, char** argv) {
  if (argc < 3) { fprintf(stderr, "usage: baker in_dir out_dir [lm,ground,probes] [lm_spp] [ground_spp] [probe_spp]\n"); return 1; }
  std::string in = argv[1], out = argv[2], what = argc > 3 ? argv[3] : "lm,ground,probes";
  int LSPP = argc > 4 ? atoi(argv[4]) : 144, GSPP = argc > 5 ? atoi(argv[5]) : 144, PSPP = argc > 6 ? atoi(argv[6]) : 144; auto want = [&](const char* k) { return what.find(k) != std::string::npos; };
  Scene S; int ntris = 0; if (!readHeader(S, in + "/scene.txt", ntris)) { fprintf(stderr, "no header\n"); return 1; } S.sunDir = norm(S.sunDir);
  S.skyMap.resize((size_t)S.SW * S.SH * 3); { FILE* f = fopen((in + "/sky.f32").c_str(), "rb"); if (!f || fread(S.skyMap.data(), 4, S.skyMap.size(), f) != S.skyMap.size()) { fprintf(stderr, "read sky\n"); return 1; } fclose(f); }
  S.tris.resize(ntris); { FILE* f = fopen((in + "/tris.bin").c_str(), "rb"); if (!f) return 1; std::vector<float> raw((size_t)65536 * 31); for (int o = 0; o < ntris; o += 65536) { int m = std::min(65536, ntris - o); if (fread(raw.data(), 124, m, f) != (size_t)m) { fprintf(stderr, "read tris\n"); return 1; }
    for (int i = 0; i < m; i++) { const float* r = &raw[(size_t)i * 31]; Tri& T = S.tris[o + i]; T.p0 = V3(r[0], r[1], r[2]); T.p1 = V3(r[3], r[4], r[5]); T.p2 = V3(r[6], r[7], r[8]); T.n0 = V3(r[9], r[10], r[11]); T.n1 = V3(r[12], r[13], r[14]); T.n2 = V3(r[15], r[16], r[17]); for (int k = 0; k < 6; k++) T.uv[k] = r[18 + k]; T.alb = V3(r[24], r[25], r[26]); T.emit = V3(r[27], r[28], r[29]); T.flags = (int)r[30]; T.gn = norm(cross(T.p1 - T.p0, T.p2 - T.p0)); } } fclose(f); }
  auto t0 = std::chrono::steady_clock::now(); S.bvh.build(S.tris); auto el = [&]() { return std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(); }; fprintf(stderr, "%d tris, bvh %zu nodes, %.2fs\n", ntris, S.bvh.nodes.size(), el());
  auto load = [&](const std::string& fn) { std::vector<float> v; FILE* f = fopen((in + fn).c_str(), "rb"); if (f) { fseek(f, 0, SEEK_END); v.resize(ftell(f) / 4); fseek(f, 0, SEEK_SET); if (fread(v.data(), 4, v.size(), f) != v.size()) v.clear(); fclose(f); } return v; };
  auto save = [&](const std::string& fn, const std::vector<float>& v) { FILE* f = fopen((out + fn).c_str(), "wb"); fwrite(v.data(), 4, v.size(), f); fclose(f); };

  // ---------------- a list of points with normals: 6 floats in, rgb + noise variance out
  if (want("ground")) { std::vector<float> P = load("/ground.bin"); int n = (int)P.size() / 6; std::vector<float> R((size_t)n * 4, -1.0f); std::atomic<int> done(0); int sq = std::max(1, (int)std::lround(std::sqrt((float)GSPP))), nc = (n + 255) / 256;
    parallel(nc, [&](int c, int) { Rng rng(0x51ED27ULL ^ ((uint64_t)c * 6151 + 5)); for (int i = c * 256; i < std::min(n, (c + 1) * 256); i++) { const float* p = &P[(size_t)i * 6]; V3 o(p[0], p[1], p[2]), nn(p[3], p[4], p[5]), acc(0, 0, 0); int bk = 0; double m1 = 0, m2 = 0; for (int a = 0; a < sq; a++) for (int b = 0; b < sq; b++) { bool fb; V3 L = vmin(radiance(S, o, cosineDir(nn, (a + rng.f()) / sq, (b + rng.f()) / sq), rng, fb), V3(12, 12, 12)); if (fb && L.x + L.y + L.z <= 0) { bk++; continue; } acc += L; float y = 0.2126f * L.x + 0.7152f * L.y + 0.0722f * L.z; m1 += y; m2 += (double)y * y; }
        int k = sq * sq - bk; if (bk > sq * sq * 0.3f) continue; float* q = &R[(size_t)i * 4]; q[0] = acc.x / k; q[1] = acc.y / k; q[2] = acc.z / k; double mu = m1 / k; q[3] = (float)std::max(0.0, (m2 / k - mu * mu) / k); } int d = ++done; if (d % 200 == 0) fprintf(stderr, "ground %.0f%% %.0fs\n", 100.0 * d / nc, el()); });
    save("/ground.f32", R); fprintf(stderr, "ground done %d points %.1fs\n", n, el()); }

  // ---------------- light in the air: 3 floats in, 7 out (mean rgb, direction xyz, valid)
  if (want("probes")) { std::vector<float> P = load("/probes.bin"); int n = (int)P.size() / 3; std::vector<float> R((size_t)n * 7, 0.0f); std::atomic<int> done(0); int sq = std::max(1, (int)std::lround(std::sqrt((float)PSPP))), nc = (n + 255) / 256;
    parallel(nc, [&](int c, int) { Rng rng(0xA5A5A5A5ULL ^ ((uint64_t)c * 104729 + 3)); for (int i = c * 256; i < std::min(n, (c + 1) * 256); i++) { V3 o(P[(size_t)i * 3], P[(size_t)i * 3 + 1], P[(size_t)i * 3 + 2]), A(0, 0, 0); V3 l1(0, 0, 0); int bk = 0; for (int a = 0; a < sq; a++) for (int b = 0; b < sq; b++) { float z = 1 - 2 * (a + rng.f()) / sq, r = std::sqrt(std::max(0.0f, 1 - z * z)), ph = 6.2831853f * (b + rng.f()) / sq; V3 d(r * std::cos(ph), z, r * std::sin(ph)); bool fb; V3 L = vmin(radiance(S, o, d, rng, fb, true), V3(14, 14, 14)); if (fb) { bk++; continue; } A += L; l1 += d * (0.2126f * L.x + 0.7152f * L.y + 0.0722f * L.z); }
        if (bk > sq * sq * 0.15f) continue; float inv = 1.0f / (sq * sq); A = A * inv; float lum = 0.2126f * A.x + 0.7152f * A.y + 0.0722f * A.z; float* q = &R[(size_t)i * 7]; q[0] = A.x; q[1] = A.y; q[2] = A.z; if (lum > 1e-6f) { V3 v = l1 * (2.0f * inv / lum); q[3] = v.x; q[4] = v.y; q[5] = v.z; } q[6] = 1; } int d = ++done; if (d % 300 == 0) fprintf(stderr, "probes %.0f%% %.0fs\n", 100.0 * d / nc, el()); });
    save("/probes.f32", R); fprintf(stderr, "probes done %d points %.1fs\n", n, el()); }
  if (!want("lm")) return 0;

  // ---------------- rasterize lightmap texels
  const int W = S.W, H = S.H;
  std::vector<Texel> tex((size_t)W * H);
  for (auto& t : tex) { t.tri = -1; t.q = -1e9f; }
  for (int ti = 0; ti < ntris; ti++) {
    const Tri& T = S.tris[ti];
    if (!(T.flags & F_LM)) continue;
    float ax = T.uv[0], ay = T.uv[1], bx = T.uv[2], by = T.uv[3], cx = T.uv[4], cy = T.uv[5];
    float area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (std::fabs(area) < 1e-9f) continue;
    int x0 = std::max(0, (int)std::floor(std::min(ax, std::min(bx, cx)) - 1)), x1 = std::min(W - 1, (int)std::ceil(std::max(ax, std::max(bx, cx)) + 1));
    int y0 = std::max(0, (int)std::floor(std::min(ay, std::min(by, cy)) - 1)), y1 = std::min(H - 1, (int)std::ceil(std::max(ay, std::max(by, cy)) + 1));
    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) {
      float px = x + 0.5f, py = y + 0.5f;
      float w0 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area;
      float w1 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area;
      float w2 = 1 - w0 - w1;
      float mn = std::min(w0, std::min(w1, w2));
      // quality: inside => >=0 ; conservative band up to ~0.75 texel outside
      float edgeLen = std::sqrt(std::fabs(area)) ;
      float q = mn * edgeLen;
      if (q < -0.75f) continue;
      Texel& tx = tex[(size_t)y * W + x];
      if (q <= tx.q) continue;
      float c0 = std::max(0.0f, w0), c1 = std::max(0.0f, w1), c2 = std::max(0.0f, w2), cs = c0 + c1 + c2;
      c0 /= cs; c1 /= cs; c2 /= cs;
      tx.q = q; tx.tri = ti; tx.gn = T.gn;
      tx.p = T.p0 * c0 + T.p1 * c1 + T.p2 * c2;
      tx.n = norm(T.n0 * c0 + T.n1 * c1 + T.n2 * c2);
    }
  }
  std::vector<int> active;
  for (int i = 0; i < W * H; i++) if (tex[i].tri >= 0) active.push_back(i);
  fprintf(stderr, "lightmap %dx%d texels %zu, spp %d\n", W, H, active.size(), LSPP);

  std::vector<float> lm((size_t)W * H * 3, 0.0f), var((size_t)W * H, 0.0f);
  std::vector<uint8_t> valid((size_t)W * H, 0);
  int sq = (int)std::sqrt((float)LSPP); if (sq * sq < LSPP) sq++;
  const int CH = 256;
  int nchunks = ((int)active.size() + CH - 1) / CH;
  std::atomic<int> done(0);
  parallel(nchunks, [&](int c, int th) {
    Rng rng(0x9E3779B97F4A7C15ULL ^ ((uint64_t)c * 7919 + 17));
    for (int k = c * CH; k < std::min((int)active.size(), (c + 1) * CH); k++) {
      int i = active[k]; const Texel& tx = tex[i];
      V3 n = tx.n; if (dot(n, tx.gn) < 0.2f) n = tx.gn;
      V3 o = tx.p + tx.gn * 3e-3f;
      V3 acc(0, 0, 0); int back = 0, cnt = 0; double m2 = 0, m1 = 0;
      for (int a = 0; a < sq; a++) for (int b = 0; b < sq; b++) {
        float u1 = (a + rng.f()) / sq, u2 = (b + rng.f()) / sq;
        V3 d = cosineDir(n, u1, u2);
        if (dot(d, tx.gn) <= 0.001f) d = norm(d + tx.gn * 0.05f);
        bool fb; V3 L = radiance(S, o, d, rng, fb);
        L = vmin(L, V3(12, 12, 12)); if (fb && L.x + L.y + L.z <= 0) back++; else { acc += L; float y = 0.2126f * L.x + 0.7152f * L.y + 0.0722f * L.z; m1 += y; m2 += (double)y * y; }
        cnt++;
      }
      if (back > cnt * 0.2f) continue;
      float inv = 1.0f / (cnt - back);
      lm[(size_t)i * 3] = acc.x * inv; lm[(size_t)i * 3 + 1] = acc.y * inv; lm[(size_t)i * 3 + 2] = acc.z * inv;
      { double nn = cnt - back, mu = m1 / nn; var[i] = (float)std::max(0.0, (m2 / nn - mu * mu) / nn); }
      valid[i] = 1;
    }
    int d = ++done; if (d % 600 == 0) fprintf(stderr, "lm %.0f%% %.0fs\n", 100.0 * d / nchunks, el());
  });
  fprintf(stderr, "\nlightmap traced %.1fs\n", el());

  // ---------------- edge-aware a-trous denoise in atlas space, held back where the
  // difference between texels is larger than their noise (keeps contact shadows)
  {
    std::vector<float> a = lm, b2 = lm, va = var, vb = var;
    const float k5[5] = {1.f / 16, 4.f / 16, 6.f / 16, 4.f / 16, 1.f / 16};
    auto Y = [&](const std::vector<float>& q, size_t i) { return 0.2126f * q[i * 3] + 0.7152f * q[i * 3 + 1] + 0.0722f * q[i * 3 + 2]; };
    for (int it = 0; it < 4; it++) {
      int step = 1 << it;
      parallel(H, [&](int y, int) {
        for (int x = 0; x < W; x++) {
          size_t i = (size_t)y * W + x; if (!valid[i]) continue;
          const Texel& t0 = tex[i]; float vs = 0, vw = 0, l0 = Y(a, i);
          for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) { int xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; size_t j = (size_t)yy * W + xx; if (!valid[j]) continue; vs += va[j]; vw += 1; }
          float sig = 2.2f * std::sqrt(vs / std::max(vw, 1.0f)) + 0.004f + 0.01f * l0;
          V3 s(0, 0, 0); float ws = 0, vv = 0;
          for (int dy = -2; dy <= 2; dy++) for (int dx = -2; dx <= 2; dx++) {
            int xx = x + dx * step, yy = y + dy * step;
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            size_t j = (size_t)yy * W + xx; if (!valid[j]) continue;
            const Texel& t1 = tex[j];
            float nd = dot(t0.gn, t1.gn); if (nd < 0.9f) continue;
            V3 dp = t1.p - t0.p; float pd = std::fabs(dot(dp, t0.gn)), dist = len(dp);
            if (pd > 0.05f || dist > 0.35f * step + 0.2f) continue;
            float w = k5[dx + 2] * k5[dy + 2] * std::pow(nd, 16.0f) * std::exp(-pd * 40.0f) * std::exp(-std::fabs(Y(a, j) - l0) / sig);
            s += V3(a[j * 3], a[j * 3 + 1], a[j * 3 + 2]) * w; ws += w; vv += va[j] * w * w;
          }
          if (ws > 0) { b2[i * 3] = s.x / ws; b2[i * 3 + 1] = s.y / ws; b2[i * 3 + 2] = s.z / ws; vb[i] = vv / (ws * ws); }
        }
      });
      a.swap(b2); va.swap(vb);
    }
    lm = a;
  }
  // ---------------- dilate into invalid / empty texels
  for (int pass = 0; pass < 6; pass++) {
    std::vector<float> nl = lm; std::vector<uint8_t> nv = valid;
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
      size_t i = (size_t)y * W + x; if (valid[i]) continue;
      V3 s(0, 0, 0); int c = 0;
      for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
        int xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        size_t j = (size_t)yy * W + xx; if (!valid[j]) continue;
        // prefer same-triangle-chart neighbours when the texel was rasterized
        s += V3(lm[j * 3], lm[j * 3 + 1], lm[j * 3 + 2]); c++;
      }
      if (c) { nl[i * 3] = s.x / c; nl[i * 3 + 1] = s.y / c; nl[i * 3 + 2] = s.z / c; nv[i] = 1; }
    }
    lm.swap(nl); valid.swap(nv);
  }
  { FILE* f = fopen((out + "/lightmap.f32").c_str(), "wb"); fwrite(lm.data(), 4, lm.size(), f); fclose(f); }

  fprintf(stderr, "light map done %.1fs\n", el()); return 0;
}
