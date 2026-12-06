// Both rendering paths use the same STEP-derived mesh, projection and part transforms.
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const light = [0.39, 0.45, 0.80];

export function cameraAt(width, height, state) {
  const { azimuth, elevation, center, zoom, separation } = state;
  const sinA = Math.sin(azimuth), cosA = Math.cos(azimuth);
  const sinE = Math.sin(elevation), cosE = Math.cos(elevation);
  const right = [-cosA, sinA, 0];
  const up = [-sinE * sinA, -sinE * cosA, cosE];
  const forward = [cosE * sinA, cosE * cosA, sinE];
  const scale = Math.min(width / 690, height / 425) * zoom / (1 + 0.45 * separation);
  return { right, up, forward, width, height, scale, center };
}

export function project(camera, x, y, z) {
  const p = [x - camera.center[0], y - camera.center[1], z - camera.center[2]];
  return [
    camera.width / 2 + dot(camera.right, p) * camera.scale,
    camera.height / 2 - dot(camera.up, p) * camera.scale,
    dot(camera.forward, p),
  ];
}

const displacement = (part, mix) => part.offset.map(v => v * mix);
const layers = {
  Structure: ['01A', '01B', '01C', '14'],
  Propulsion: ['02A', '02B', '02C', '03', '04'],
  Power: ['08', '09', '11'],
  Parcel: ['15', '16', '17'],
};
const colors = { Structure: [160, 189, 205], Propulsion: [248, 155, 87], Avionics: [126, 225, 196], Power: [153, 168, 251], Parcel: [249, 205, 111] };
export const subsystem = code => Object.keys(layers).find(key => layers[key].includes(code)) ?? 'Avionics';
const partColor = (part, mesh, state) => state.handoff && mesh.motion === 1 ? [238, 173, 105]
  : state.handoff && mesh.motion === 2 ? [142, 244, 210]
  : part.code === state.selected ? [255, 195, 112]
  : state.colors ? colors[part.layer] : mesh.color;

// Both renderers and hit testing rotate vertices around the same CAD axes.
function rotation(model, part, mesh, state) {
  if (mesh.motion === 1) return [model.doorPivot, state.door];
  if (part.code === '04') return [part.center, part.spinDirection * (state.rotor || 0)];
  return [[0, 0, 0], 0];
}
const visiblePart = (part, state) => (!state.layer || state.layer === part.layer) && (!state.isolate || part.code === state.selected);
const visibleMesh = (mesh, state) => mesh.motion !== 2 || state.pin;

function webglRenderer(canvas, gl, model) {
  const vertex = `#version 300 es
    in vec3 position;
    uniform vec3 right, up, forward, center, shift, hinge;
    uniform vec2 scale, door;
    out vec3 world;
    void main() {
      vec3 p = position / ${model.units.toFixed(1)};
      vec2 d = p.xy - hinge.xy;
      p.xy = hinge.xy + mat2(door.x, door.y, -door.y, door.x) * d;
      world = p + shift;
      vec3 v = world - center;
      gl_Position = vec4(dot(right, v) * scale.x, dot(up, v) * scale.y, -dot(forward, v) / 1800.0, 1.0);
    }`;
  const fragment = `#version 300 es
    precision highp float;
    in vec3 world;
    uniform vec3 color;
    out vec4 pixel;
    void main() {
      vec3 normal = normalize(cross(dFdx(world), dFdy(world)));
      float shade = 0.58 + 0.46 * max(0.0, dot(normal, vec3(0.39, 0.45, 0.80)));
      pixel = vec4(min(vec3(1.0), color * shade + 0.028), 1.0);
    }`;
  const shader = (type, source) => {
    const object = gl.createShader(type);
    gl.shaderSource(object, source);
    gl.compileShader(object);
    if (!gl.getShaderParameter(object, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(object));
    return object;
  };
  const program = gl.createProgram();
  const vs = shader(gl.VERTEX_SHADER, vertex), fs = shader(gl.FRAGMENT_SHADER, fragment);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  const attr = gl.getAttribLocation(program, 'position');
  const uniform = Object.fromEntries(
    ['right', 'up', 'forward', 'center', 'shift', 'hinge', 'scale', 'door', 'color']
      .map(name => [name, gl.getUniformLocation(program, name)])
  );
  const arrays = new Map();
  for (const part of model.parts) {
    for (const mesh of part.meshes) {
      const vao = gl.createVertexArray();
      arrays.set(mesh, vao);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(attr);
      gl.vertexAttribPointer(attr, 3, gl.SHORT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    }
  }
  return (camera, state, ratio) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const key of ['right', 'up', 'forward', 'center']) gl.uniform3fv(uniform[key], camera[key]);
    gl.uniform2f(uniform.scale, 2 * camera.scale * ratio / canvas.width, 2 * camera.scale * ratio / canvas.height);
    for (const part of model.parts) {
      if (!visiblePart(part, state)) continue;
      gl.uniform3fv(uniform.shift, displacement(part, state.separation));
      for (const mesh of part.meshes) {
        if (!visibleMesh(mesh, state)) continue;
        const [pivot, angle] = rotation(model, part, mesh, state);
        gl.uniform3fv(uniform.hinge, pivot);
        gl.uniform2f(uniform.door, Math.cos(angle), Math.sin(angle));
        gl.uniform3fv(uniform.color, partColor(part, mesh, state).map(c => c / 255));
        gl.bindVertexArray(arrays.get(mesh));
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
      }
    }
  };
}

function projectedMesh(mesh, units, [pivot, angle], shift, camera) {
  const points = mesh.points ??= new Float32Array(mesh.positions.length);
  const [rx, ry, rz] = camera.right;
  const [ux, uy, uz] = camera.up;
  const [fx, fy, fz] = camera.forward;
  const [sx, sy, sz] = shift.map((v, i) => v - camera.center[i]);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const [hx, hy] = pivot;
  const width = camera.width / 2, height = camera.height / 2, scale = camera.scale;
  for (let i = 0; i < points.length; i += 3) {
    const x = mesh.positions[i] / units - hx;
    const y = mesh.positions[i + 1] / units - hy;
    const z = mesh.positions[i + 2] / units + sz;
    const wX = x * cos - y * sin + hx + sx, wY = x * sin + y * cos + hy + sy;
    points[i] = width + (rx * wX + ry * wY + rz * z) * scale;
    points[i + 1] = height - (ux * wX + uy * wY + uz * z) * scale;
    points[i + 2] = fx * wX + fy * wY + fz * z;
  }
  return points;
}

function eachVisibleMesh(model, camera, state, visit) {
  for (const part of model.parts) {
    if (!visiblePart(part, state)) continue;
    const shift = displacement(part, state.separation);
    for (const mesh of part.meshes) {
      if (visibleMesh(mesh, state)) visit(part, mesh, projectedMesh(mesh, model.units, rotation(model, part, mesh, state), shift, camera));
    }
  }
}

function softwareRenderer(canvas, model) {
  const ctx = canvas.getContext('2d');
  const colors = new Map();
  return (camera, state, ratio) => {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, camera.width, camera.height);
    const faces = [];
    const lx = dot(camera.right, light), ly = dot(camera.up, light), lz = dot(camera.forward, light);
    const scale = camera.scale;
    eachVisibleMesh(model, camera, state, (part, mesh, p) => {
      const rgb = partColor(part, mesh, state);
      const key = rgb.join(',');
      if (!colors.has(key)) colors.set(key, Array.from({ length: 16 }, (_, i) => {
        const shade = 0.58 + i * 0.46 / 15;
        return `rgb(${rgb.map(c => Math.min(255, Math.round(c * shade + 7))).join(',')})`;
      }));
      const palette = colors.get(key);
      const index = mesh.indices;
      for (let j = 0; j < index.length; j += 3) {
        const a = index[j] * 3, b = index[j + 1] * 3, c = index[j + 2] * 3;
        const x1 = p[b] - p[a], x2 = p[c] - p[a];
        const y1 = p[a + 1] - p[b + 1], y2 = p[a + 1] - p[c + 1];
        const nz = x1 * y2 - y1 * x2;
        if (nz < 0.22) continue;
        const z1 = (p[b + 2] - p[a + 2]) * scale, z2 = (p[c + 2] - p[a + 2]) * scale;
        const nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2;
        const brightness = Math.max(0, Math.min(1, (nx * lx + ny * ly + nz * lz) / Math.hypot(nx, ny, nz)));
        faces.push([p[a + 2] + p[b + 2] + p[c + 2], p, a, b, c, palette[Math.round(brightness * 15)]]);
      }
    });
    faces.sort((a, b) => a[0] - b[0]);
    ctx.lineWidth = 0.45;
    for (const [, p, a, b, c, paint] of faces) {
      ctx.fillStyle = ctx.strokeStyle = paint;
      ctx.beginPath();
      ctx.moveTo(p[a], p[a + 1]);
      ctx.lineTo(p[b], p[b + 1]);
      ctx.lineTo(p[c], p[c + 1]);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
    }
  };
}

export function pickPart(model, camera, state, x, y) {
  let selected = '', nearest = -Infinity;
  eachVisibleMesh(model, camera, state, (part, mesh, p) => {
    const index = mesh.indices;
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
      const ax = p[a], ay = p[a + 1], bx = p[b], by = p[b + 1], cx = p[c], cy = p[c + 1];
      if (x < Math.min(ax, bx, cx) || x > Math.max(ax, bx, cx) || y < Math.min(ay, by, cy) || y > Math.max(ay, by, cy)) continue;
      const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (area >= -0.01) continue;
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / area;
      const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / area;
      const w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0) continue;
      const depth = u * p[a + 2] + v * p[b + 2] + w * p[c + 2];
      if (depth > nearest) { nearest = depth; selected = part.code; }
    }
  });
  return selected;
}

export function createRenderer(canvas, model) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (gl) {
    try {
      return { canvas, mode: 'WebGL', draw: webglRenderer(canvas, gl, model) };
    } catch (error) {
      console.warn('Using the software CAD renderer', error);
      const replacement = canvas.cloneNode();
      canvas.replaceWith(replacement);
      canvas = replacement;
    }
  }
  return { canvas, mode: 'Canvas', draw: softwareRenderer(canvas, model) };
}
