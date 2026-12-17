import { Vector3 } from 'three/webgpu';

// Target the centreline at constrictions. Elsewhere start turning before the
// waypoint, leaving room for the velocity vector to swing behind the nose.
const turn = (label: string, x: number, y: number, z: number, radius = 52) => ({
  label,
  position: new Vector3(x, y, z),
  radius,
});

/** Clockwise sightseeing circuit. The final leg resumes ordinary dock assistance. */
export const TOUR = [
  turn('여객선 아래로 통과', 4, -18, -234),
  turn('낮은 구름 속으로 진입', 0, -171, -675),
  turn('고가교 아래로 통과', -19, -184, -1020, 12),
  turn('서쪽 아치 통과', -47, -178, -1230),
  turn('절벽을 따라 상승', -318, -51, -1420),
  turn('북쪽 지붕 위를 낮게 비행', -983, -28, -1565),
  turn('종탑을 돌아 선회', -1189, 62, -1412),
  turn('높은 구름 속으로 진입', -415, 205, -735, 30),
  turn('서쪽으로 하강', -736, 43, -50),
  turn('외항을 돌아 비행', -755, 24, 156),
  turn('남쪽 바람을 가로질러 비행', -426, -64, 402),
  turn('남쪽 섬 방문', 483, -61, 561),
  turn('지붕 위에서 기울여 선회', 654, -49, 426),
  turn('동쪽 섬으로 이동', 1072, 14, -274),
  turn('동쪽 탑을 돌아 선회', 1146, 45, -517),
  turn('화물 항로 횡단', 710, 39, -1268),
  turn('높은 첨탑 통과', 548, 19, -1303),
  turn('도시 외벽을 따라 비행', 366, 19, -1030),
  turn('폭포를 향해 급강하', 380, -80, -815),
  turn('폭포 주변을 낮게 비행', 242, -205, -780, 18),
  turn('안개를 벗어나 상승', 31, -147, -756),
  turn('착륙을 위해 남쪽으로 선회', -53, -121, -587),
  turn('부두와 기수 정렬', 141, -100, -514),
  turn('부두로 접근', 165, -118, -724),
];
