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
    in vec4 material;
    uniform vec3 right, up, forward, center, shift, hinge, rotorHub, tint;
    uniform vec2 scale, door, rotor;
    uniform bool showPin, handoff;
    out vec3 world;
    flat out vec3 color;
    void main() {
      vec3 p = position / ${model.units.toFixed(1)};
      vec2 axis = material.w == 1.0 ? hinge.xy : rotorHub.xy;
      vec2 rotation = material.w == 1.0 ? door : rotor;
      p.xy = axis + mat2(rotation.x, rotation.y, -rotation.y, rotation.x) * (p.xy - axis);
      world = p + shift;
      vec3 v = world - center;
      gl_Position = vec4(dot(right, v) * scale.x, dot(up, v) * scale.y, -dot(forward, v) / 1800.0, 1.0);
      if (material.w == 2.0 && !showPin) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      color = tint.r < 0.0 ? material.rgb : tint;
      if (handoff && material.w == 1.0) color = vec3(238, 173, 105);
      if (handoff && material.w == 2.0) color = vec3(142, 244, 210);
      color /= 255.0;
    }`;
  const fragment = `#version 300 es
    precision highp float;
    in vec3 world;
    flat in vec3 color;
    out vec4 pixel;
    void main() {
      vec3 normal = normalize(cross(dFdx(world), dFdy(world)));
      float shade = 0.58 + 0.46 * max(0.0, dot(normal, vec3(0.39, 0.45, 0.80)));
      // A cool fill keeps the dark propellers visible against the studio background.
      vec3 fill = vec3(0.028) + (1.0 - max(max(color.r, color.g), color.b)) * vec3(0.065, 0.091, 0.11);
      pixel = vec4(min(vec3(1.0), color * shade + fill), 1.0);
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
  const uniform = Object.fromEntries(
    ['right', 'up', 'forward', 'center', 'shift', 'hinge', 'rotorHub', 'scale', 'door', 'rotor', 'tint', 'showPin', 'handoff']
      .map(name => [name, gl.getUniformLocation(program, name)])
  );
  gl.uniform3fv(uniform.hinge, model.doorPivot);
  // Material and motion travel with each vertex. All meshes of a part share one draw.
  const meshes = model.parts.flatMap(part => part.meshes);
  const positions = new Int16Array(meshes.reduce((n, mesh) => n + mesh.positions.length, 0));
  const materials = new Uint8Array(positions.length / 3 * 4);
  const indices = new Uint32Array(meshes.reduce((n, mesh) => n + mesh.indices.length, 0));
  let vertexOffset = 0, index = 0;
  const batches = model.parts.map(part => {
    const start = index;
    for (const mesh of part.meshes) {
      positions.set(mesh.positions, vertexOffset * 3);
      const material = [...mesh.color, mesh.motion];
      const count = mesh.positions.length / 3;
      for (let i = vertexOffset; i < vertexOffset + count; i++) materials.set(material, i * 4);
      for (const n of mesh.indices) indices[index++] = vertexOffset + n;
      vertexOffset += count;
    }
    return { part, start: start * indices.BYTES_PER_ELEMENT, count: index - start };
  });
  function attribute(name, data, size, type) {
    const loc = gl.getAttribLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, type, false, 0, 0);
  }
  attribute('position', positions, 3, gl.SHORT);
  attribute('material', materials, 4, gl.UNSIGNED_BYTE);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  return (camera, state, ratio) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const key of ['right', 'up', 'forward', 'center']) gl.uniform3fv(uniform[key], camera[key]);
    gl.uniform2f(uniform.scale, 2 * camera.scale * ratio / canvas.width, 2 * camera.scale * ratio / canvas.height);
    gl.uniform2f(uniform.door, Math.cos(state.door), Math.sin(state.door));
    gl.uniform1i(uniform.showPin, state.pin ? 1 : 0);
    gl.uniform1i(uniform.handoff, state.handoff ? 1 : 0);
    for (const { part, start, count } of batches) {
      if (!visiblePart(part, state)) continue;
      gl.uniform3fv(uniform.shift, displacement(part, state.separation));
      gl.uniform3fv(uniform.rotorHub, part.center);
      const angle = part.code === '04' ? part.spinDirection * (state.rotor || 0) : 0;
      gl.uniform2f(uniform.rotor, Math.cos(angle), Math.sin(angle));
      gl.uniform3fv(uniform.tint, part.code === state.selected ? [255, 195, 112] : state.colors ? colors[part.layer] : [-1, -1, -1]);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, start);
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
  const palettes = new Map();
  let image, pixels, depth;
  return (camera, state, ratio) => {
    const width = canvas.width, height = canvas.height;
    if (!image || image.width !== width || image.height !== height) {
      image = ctx.createImageData(width, height);
      pixels = new Uint32Array(image.data.buffer);
      depth = new Float32Array(width * height);
    }
    pixels.fill(0);
    depth.fill(-Infinity);
    const lx = dot(camera.right, light), ly = dot(camera.up, light), lz = dot(camera.forward, light);
    const scale = camera.scale * ratio;
    const viewport = { ...camera, width, height, scale };
    eachVisibleMesh(model, viewport, state, (part, mesh, points) => {
      const rgb = partColor(part, mesh, state);
      const key = rgb[0] * 65536 + rgb[1] * 256 + rgb[2];
      if (!palettes.has(key)) {
        const rgba = new Uint8ClampedArray(32 * 4);
        const darkness = 1 - Math.max(...rgb) / 255;
        const fill = [17, 23, 28].map(v => 7 + v * darkness);
        for (let i = 0; i < 32; i++) {
          const shade = 0.58 + i * 0.46 / 31;
          for (let j = 0; j < 3; j++) rgba[i * 4 + j] = rgb[j] * shade + fill[j];
          rgba[i * 4 + 3] = 255;
        }
        palettes.set(key, new Uint32Array(rgba.buffer));
      }
      const palette = palettes.get(key), indices = mesh.indices;
      for (let t = 0; t < indices.length; t += 3) {
        const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
        const ax = points[a], ay = points[a+1], az = points[a+2];
        const bx = points[b], by = points[b+1], cx = points[c], cy = points[c+1];
        const abx = bx - ax, aby = by - ay, acx = cx - ax, acy = cy - ay;
        const area = acx * aby - abx * acy;
        if (area <= 0.02) continue;
        const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .5));
        const right = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - .5));
        const top = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5));
        const bottom = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - .5));
        if (left > right || top > bottom) continue;
        const abz = points[b+2] - az, acz = points[c+2] - az;
        const nx = (acy * abz - aby * acz) * scale, ny = (abz * acx - abx * acz) * scale;
        const intensity = (nx * lx + ny * ly + area * lz) / Math.sqrt(nx * nx + ny * ny + area * area);
        const paint = palette[Math.round(Math.max(0, Math.min(1, intensity)) * 31)];
        // Edge functions give screen coverage and interpolate depth per pixel.
        const du = -acy, dv = aby;
        let rowU = du * (left + .5 - ax) + acx * (top + .5 - ay);
        let rowV = dv * (left + .5 - ax) - abx * (top + .5 - ay);
        for (let y = top; y <= bottom; y++, rowU += acx, rowV -= abx) {
          let u = rowU, v = rowV, i = y * width + left;
          for (let x = left; x <= right; x++, i++, u += du, v += dv) {
            if (u < 0 || v < 0 || u + v > area) continue;
            const z = az + (u * abz + v * acz) / area;
            if (z > depth[i]) { depth[i] = z; pixels[i] = paint; }
          }
        }
      }
    });
    ctx.putImageData(image, 0, 0);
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
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, failIfMajorPerformanceCaveat: true });
  if (gl) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const driver = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
    // Software-only GL drivers run the full shader pipeline on the CPU.
    if (!/swiftshader|llvmpipe|softpipe|software rasterizer/i.test(driver)) {
      try {
        return { canvas, mode: 'WebGL', draw: webglRenderer(canvas, gl, model) };
      } catch (error) {
        console.warn('Using the software CAD renderer', error);
      }
    }
    const replacement = canvas.cloneNode(false);
    canvas.replaceWith(replacement);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    canvas = replacement;
  }
  return { canvas, mode: 'Canvas', draw: softwareRenderer(canvas, model) };
}
