/** Temporary PMREM generator/room resources are not owned by the rendered scene. */
export const ENVIRONMENT_MAP_SCRIPT = `
function createEnvironmentMap(T, RoomEnvironment, renderer) {
  const room = new RoomEnvironment();
  const generator = new T.PMREMGenerator(renderer);
  try {
    return generator.fromScene(room, 0.04).texture;
  } finally {
    try { generator.dispose(); } finally { room.dispose(); }
  }
}
`;
