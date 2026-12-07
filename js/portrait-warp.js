(() => {
  const frame = document.querySelector("[data-portrait-pixels]");
  const image = frame?.querySelector("img");
  if (!frame || !image) return;

  const canvas = document.createElement("canvas");
  canvas.className = "portfolio-avatar-canvas";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl) return;

  const vertexSource = `
    attribute vec2 aPosition;
    varying highp vec2 vUv;
    void main() {
      vUv = aPosition * 0.5 + 0.5;
      gl_Position = vec4(aPosition, 0.0, 1.0);
    }
  `;
  const fragmentSource = `
    precision highp float;
    uniform sampler2D uImage;
    uniform vec2 uCropScale, uCropOffset;
    uniform float uTrailCount;
    uniform vec4 uTrails[96];
    uniform vec4 uFaceEyes, uFaceShape;
    uniform float uContact, uGrabCount;
    uniform vec4 uGrabs[32];
    uniform highp vec2 uPortraitSize;
    uniform vec4 uEyeCenters, uMouthCorners;
    varying vec2 vUv;
    void main() {
      vec2 source = vUv;
      float influence = 0.0;
      vec2 hoverOffset = vec2(0.0);
      float totalWeight = 0.0;
      for (int i = 0; i < 96; i++) {
        if (float(i) >= uTrailCount) break;
        float distanceToCursor = length((vUv-uTrails[i].xy)*uPortraitSize);
        vec2 motion = uTrails[i].zw;
        float local = (1.0-smoothstep(0.0, 22.0, distanceToCursor))*min(1.0, length(motion)/0.5);
        influence = max(influence, local);
        hoverOffset += local*motion;
        totalWeight += local;
      }
      vec2 smear = hoverOffset/max(totalWeight, 1.0)*influence/uPortraitSize;

      // Newest inverse warp first, preserving the deformation underneath each grab.
      for (int i = 0; i < 32; i++) {
        if (float(i) < uGrabCount) {
          vec2 grabOffset = uGrabs[i].zw;
          float travel = length(grabOffset*uPortraitSize);
          vec2 brushCenter = uGrabs[i].xy+grabOffset*0.5;
          float distanceToGrab = length((source-brushCenter)*uPortraitSize);
          float grabWeight = 1.0-smoothstep(2.0, 13.0+travel*0.65, distanceToGrab);
          source -= grabOffset*grabWeight;
        }
      }
      // Smooth local texture warps change facial features without breaking the mask.
      vec2 headDelta = (source-vec2(0.5, 0.59))/vec2(0.29, 0.30);
      float head = exp(-dot(headDelta, headDelta)*1.5);
      vec2 samplePosition = source;
      samplePosition.x += (source.x-0.5)*uFaceShape.x*head;
      samplePosition.x += (source.y-0.56)*uFaceShape.w*head;
      vec2 jawDelta = (source-vec2(0.5, 0.43))/vec2(0.23, 0.16);
      samplePosition.y += (source.y-0.48)*uFaceShape.y*exp(-dot(jawDelta, jawDelta));
      vec2 leftEye = (source-uEyeCenters.xy)/vec2(0.085, 0.04);
      vec2 rightEye = (source-uEyeCenters.zw)/vec2(0.085, 0.04);
      samplePosition -= uFaceEyes.xy*exp(-dot(leftEye, leftEye)*1.4);
      samplePosition -= uFaceEyes.zw*exp(-dot(rightEye, rightEye)*1.4);
      vec2 mouthCenter = (uMouthCorners.xy+uMouthCorners.zw)*0.5;
      vec2 mouth = (source-mouthCenter)/vec2(0.12, 0.055);
      samplePosition.y -= uFaceShape.z*exp(-dot(mouth, mouth)*1.5);
      // Contact hover: large eyes, gently raised mouth corners.
      vec2 leftDelta = source-uEyeCenters.xy;
      vec2 rightDelta = source-uEyeCenters.zw;
      float leftBulge = 1.0-smoothstep(0.0, 1.0, length(leftDelta/vec2(0.12, 0.045)));
      float rightBulge = 1.0-smoothstep(0.0, 1.0, length(rightDelta/vec2(0.12, 0.045)));
      float magnify = (1.0-1.0/2.8)*uContact;
      samplePosition -= (leftDelta*leftBulge + rightDelta*rightBulge)*magnify;
      float smileLift = 0.022*uContact;
      vec2 leftCorner = (source-(uMouthCorners.xy+vec2(0.0, smileLift)))/vec2(0.045, 0.035);
      vec2 rightCorner = (source-(uMouthCorners.zw+vec2(0.0, smileLift)))/vec2(0.045, 0.035);
      float cornerMask = max(exp(-dot(leftCorner, leftCorner)*1.6), exp(-dot(rightCorner, rightCorner)*1.6));
      samplePosition.y -= smileLift*cornerMask;
      samplePosition = clamp(samplePosition-smear, vec2(0.0), vec2(1.0));
      vec2 photoUv = uCropOffset + samplePosition*uCropScale;
      gl_FragColor = texture2D(uImage, photoUv);
    }
  `;

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      throw new Error("Portrait shader could not compile");
    }
    return shader;
  };

  const start = () => {
    if (!image.naturalWidth || frame.classList.contains("has-portrait-warp")) return;
    try {
      const program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
      gl.useProgram(program);
      const portraitWidth = 120;
      const portraitHeight = 160;
      gl.uniform2f(gl.getUniformLocation(program, "uPortraitSize"), portraitWidth, portraitHeight);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, "aPosition");
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      // Match the CSS object-fit crop inside the 120 × 160 portrait.
      const aspect = (image.naturalWidth / image.naturalHeight) / (portraitWidth / portraitHeight);
      const cropX = aspect > 1 ? 1 / aspect : 1;
      const cropY = aspect < 1 ? aspect : 1;
      const zoom = 1.25;
      const zoomX = cropX / zoom;
      const zoomY = cropY / zoom;
      gl.uniform2f(gl.getUniformLocation(program, "uCropScale"), zoomX, zoomY);
      gl.uniform2f(gl.getUniformLocation(program, "uCropOffset"),
        (1 - cropX) / 2 + (cropX - zoomX) / 2,
        (1 - cropY) * (1 - 0.6979) + (cropY - zoomY) / 2);

      // Measured on the 960 × 1280 source photograph, then mapped through its crop.
      const landmark = (x, y) => [
        (x / image.naturalWidth - ((1 - cropX) / 2 + (cropX - zoomX) / 2)) / zoomX,
        (1 - y / image.naturalHeight - ((1 - cropY) * (1 - 0.6979) + (cropY - zoomY) / 2)) / zoomY,
      ];
      gl.uniform4fv(gl.getUniformLocation(program, "uEyeCenters"), [...landmark(403, 569), ...landmark(578, 569)]);
      gl.uniform4fv(gl.getUniformLocation(program, "uMouthCorners"), [...landmark(422, 729), ...landmark(552, 731)]);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);

      const trailsUniform = gl.getUniformLocation(program, "uTrails[0]");
      const trailCountUniform = gl.getUniformLocation(program, "uTrailCount");
      const contactUniform = gl.getUniformLocation(program, "uContact");
      let contactAmount = 0;
      let hoveredContact;
      let focusedContact;
      const faceEyesUniform = gl.getUniformLocation(program, "uFaceEyes");
      const faceShapeUniform = gl.getUniformLocation(program, "uFaceShape");
      const faceVariants = new Map([[0, new Float32Array(8)]]);
      const currentFace = new Float32Array(8);
      const randomBetween = (min, max) => min + Math.random() * (max - min);
      const faceForProject = (index) => {
        if (!faceVariants.has(index)) {
          const face = new Float32Array([
            randomBetween(-0.012, 0.012), randomBetween(-0.025, 0.04),
            randomBetween(-0.012, 0.012), randomBetween(-0.025, 0.04),
            randomBetween(-0.14, 0.14), randomBetween(-0.12, 0.12),
            randomBetween(-0.025, 0.025), randomBetween(-0.08, 0.08),
          ]);
          if (index % 3 === 1) {
            face[1] = randomBetween(0.025, 0.045);
            face[3] = randomBetween(0.02, 0.04);
          } else if (index % 3 === 2) {
            face[1] = randomBetween(-0.03, -0.015);
            face[3] = randomBetween(0.02, 0.04);
          } else {
            face[4] = randomBetween(0.1, 0.18);
            face[6] = randomBetween(0.015, 0.03);
          }
          faceVariants.set(index, face);
        }
        return faceVariants.get(index);
      };
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
      const projects = [...document.querySelectorAll("[data-portfolio-project]")];
      const scroller = document.scrollingElement || document.documentElement;
      const readScroll = () => Math.max(0, scroller.scrollTop);
      let faceStops = [0];
      let faceTangents = [];
      let targetScroll = readScroll();
      let faceScroll = targetScroll;

      function measureFaceStops() {
        const end = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        const scroll = readScroll();
        const viewportMiddle = scroller.clientHeight / 2;
        const last = projects.length - 1;
        faceStops = projects.map((project, i) => {
          if (i === 0) return 0;
          if (i === last) return end;
          const { top, height } = project.getBoundingClientRect();
          return Math.max(0, Math.min(end, scroll + top + height / 2 - viewportMiddle));
        });
        if (faceStops.some((stop, i) => i > 0 && stop <= faceStops[i - 1])) {
          faceStops = projects.map((_, i) => i * end / last);
        }
        // Match velocities on both sides of a keyframe without overshooting a pose.
        faceTangents = faceStops.map((stop, i) => {
          const tangent = new Float32Array(8);
          if (!i || i === last || !end) return tangent;
          const before = faceForProject(i - 1), here = faceForProject(i), after = faceForProject(i + 1);
          for (let j = 0; j < 8; j++) {
            const a = (here[j] - before[j]) / (stop - faceStops[i - 1]);
            const b = (after[j] - here[j]) / (faceStops[i + 1] - stop);
            if (a * b > 0) tangent[j] = Math.sign(a) * Math.min(Math.abs(a), Math.abs(b));
          }
          return tangent;
        });
      }

      function sampleFace(scroll) {
        const last = faceStops.length - 1;
        if (last < 1 || scroll <= 0 || !faceStops[last]) {
          currentFace.set(faceForProject(0));
          return;
        }
        if (scroll >= faceStops[last]) {
          currentFace.set(faceForProject(last));
          return;
        }
        let left = 0;
        while (scroll > faceStops[left + 1]) left++;
        const start = faceStops[left], span = faceStops[left + 1] - start;
        const f = (scroll - start) / span, f2 = f * f, f3 = f2 * f;
        const a = faceForProject(left), b = faceForProject(left + 1);
        const ma = faceTangents[left], mb = faceTangents[left + 1];
        for (let j = 0; j < 8; j++) {
          currentFace[j] = a[j] + (b[j] - a[j]) * (3 * f2 - 2 * f3)
            + span * (ma[j] * (f3 - 2 * f2 + f) + mb[j] * (f3 - f2));
        }
      }

      measureFaceStops();
      let drag;
      const grabUniform = gl.getUniformLocation(program, "uGrabs[0]");
      const grabCountUniform = gl.getUniformLocation(program, "uGrabCount");
      const grabs = [];
      const grabData = new Float32Array(32 * 4);
      const trails = [];
      let lastPointer;
      let pointerInside = false;
      const trailCapacity = 96;
      const trailData = new Float32Array(trailCapacity * 4);
      let visible = true;
      let animation;
      let previousTime = 0;

      const draw = (time) => {
        animation = undefined;
        if (document.hidden || !visible || gl.isContextLost()) return;
        const chasingScroll = Math.abs(targetScroll - faceScroll) > 0.25;
        if (time - previousTime < (chasingScroll ? 15 : 32)) {
          animation = requestAnimationFrame(draw);
          return;
        }
        const deltaTime = previousTime ? Math.min((time-previousTime)/1000, 0.1) : 1/30;
        previousTime = time;
        for (let i = grabs.length - 1; i >= 0; i--) {
          if (grabs[i] !== drag && time-grabs[i].releasedAt >= 5400) grabs.splice(i, 1);
        }
        const visibleGrabs = grabs.slice(-32).reverse();
        grabData.fill(0);
        visibleGrabs.forEach((grab, i) => {
          const progress = grab === drag ? 0 : Math.max(0, Math.min(1, (time-grab.releasedAt-3000)/2400));
          const remaining = 1-progress;
          const fade = reducedMotion.matches && grab !== drag ? 0 : remaining*remaining*(3-2*remaining);
          const distance = Math.hypot(grab.dx*portraitWidth, grab.dy*portraitHeight);
          // Increasing resistance, with a positive response at every drag distance.
          const resistance = distance > 0 ? 8*Math.log1p(distance/8)/distance : 1;
          grabData.set([grab.x, grab.y, grab.dx*resistance*fade, grab.dy*resistance*fade], i*4);
        });
        gl.uniform4fv(grabUniform, grabData);
        gl.uniform1f(grabCountUniform, visibleGrabs.length);
        // Follow scroll with a short, time-based lag, not a delayed case switch.
        if (reducedMotion.matches || !chasingScroll) faceScroll = targetScroll;
        else faceScroll += (targetScroll - faceScroll) * -Math.expm1(-deltaTime / 0.16);
        sampleFace(faceScroll);
        const contactTarget = hoveredContact || focusedContact ? 1 : 0;
        const contactEase = reducedMotion.matches ? 1 : 1-Math.exp(-deltaTime*(contactTarget ? 10 : 4));
        contactAmount += (contactTarget-contactAmount)*contactEase;
        gl.uniform1f(contactUniform, contactAmount);
        gl.uniform4fv(faceEyesUniform, currentFace.subarray(0, 4));
        gl.uniform4fv(faceShapeUniform, currentFace.subarray(4, 8));
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        const width = Math.round(portraitWidth * dpr);
        const height = Math.round(portraitHeight * dpr);
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          gl.viewport(0, 0, width, height);
        }
        if (pointerInside && trails.length) trails[trails.length - 1].updated = time;
        for (let i = trails.length - 1; i >= 0; i--) {
          if (time - trails[i].updated > 5400) trails.splice(i, 1);
        }
        trailData.fill(0);
        trails.forEach((point, i) => {
          const release = Math.max(0, (time - point.updated - 3000) / 2400);
          const remaining = 1 - Math.min(1, release);
          // A longer hold and return preserve early strokes during repeated passes.
          const strength = remaining * remaining * (3 - 2 * remaining);
          const fade = reducedMotion.matches ? 0 : strength;
          trailData.set([point.x, point.y, point.dx * fade, point.dy * fade], i * 4);
        });
        gl.uniform1f(trailCountUniform, trails.length);
        gl.uniform4fv(trailsUniform, trailData);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        frame.classList.add("has-portrait-warp");
        if (!reducedMotion.matches && (
          chasingScroll || Math.abs(contactTarget - contactAmount) > 0.001 ||
          trails.length || grabs.length
        )) animation = requestAnimationFrame(draw);
      };
      const resume = () => {
        if (!animation && visible && !document.hidden) animation = requestAnimationFrame(draw);
      };

      const onFaceScroll = () => {
        targetScroll = readScroll();
        resume();
      };
      const onFaceLayout = () => {
        measureFaceStops();
        onFaceScroll();
      };
      window.addEventListener("scroll", onFaceScroll, { passive: true });
      window.addEventListener("resize", onFaceLayout);
      const faceLayout = new ResizeObserver(onFaceLayout);
      faceLayout.observe(document.body);
      projects.forEach((project) => faceLayout.observe(project));
      document.querySelectorAll(".portfolio-contacts a, .portfolio-contacts button").forEach((contact) => {
        contact.addEventListener("pointerenter", (event) => {
          if (event.pointerType === "touch") return;
          hoveredContact = contact;
          resume();
        });
        contact.addEventListener("pointerleave", () => {
          if (hoveredContact === contact) hoveredContact = undefined;
          resume();
        });
        contact.addEventListener("focus", () => {
          if (contact.matches(":focus-visible")) focusedContact = contact;
          resume();
        });
        contact.addEventListener("blur", () => {
          if (focusedContact === contact) focusedContact = undefined;
          resume();
        });
      });
      image.draggable = false;
      frame.addEventListener("dragstart", (event) => event.preventDefault());
      const pointerPosition = (event) => {
        const bounds = frame.getBoundingClientRect();
        return [(event.clientX-bounds.left)/bounds.width, 1-(event.clientY-bounds.top)/bounds.height];
      };
      frame.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || drag) return;
        const [x, y] = pointerPosition(event);
        if (Math.hypot((x-0.5)*2, (y-0.5)*2) > 1) return;
        event.preventDefault();
        drag = { pointerId: event.pointerId, x, y, dx: 0, dy: 0, releasedAt: Infinity };
        grabs.push(drag);
        pointerInside = true;
        frame.setPointerCapture(event.pointerId);
        frame.classList.add("is-dragging");
        lastPointer = { x, y, time: performance.now() };
        resume();
      });
      const releaseDrag = (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const pointerId = drag.pointerId;
        drag.releasedAt = performance.now();
        drag = undefined;
        pointerInside = false;
        lastPointer = undefined;
        frame.classList.remove("is-dragging");
        const now = performance.now();
        trails.forEach((point) => { point.updated = now; });
        if (frame.hasPointerCapture(pointerId)) frame.releasePointerCapture(pointerId);
        resume();
      };
      frame.addEventListener("pointerup", releaseDrag);
      frame.addEventListener("pointercancel", releaseDrag);
      frame.addEventListener("lostpointercapture", releaseDrag);
      frame.append(canvas);
      frame.addEventListener("pointermove", (event) => {
        const dragging = drag && drag.pointerId === event.pointerId;
        if (event.pointerType === "touch" && !dragging) return;
        if (dragging) event.preventDefault();
        pointerInside = true;
        const bounds = frame.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width;
        const y = 1 - (event.clientY - bounds.top) / bounds.height;
        const now = performance.now();
        if (dragging) {
          // Record direct pointer travel; the shader bounds its local brush deformation.
          drag.dx = x-drag.x;
          drag.dy = y-drag.y;
          resume();
          return;
        }
        const previousPointer = lastPointer;
        lastPointer = { x, y, time: now };
        if (!previousPointer) return;
        const dx = (x - previousPointer.x) * portraitWidth;
        const dy = (y - previousPointer.y) * portraitHeight;
        const distance = Math.hypot(dx, dy);
        if (distance < 0.1) return;
        const speed = distance / Math.max(8, now - previousPointer.time) * 16;
        const amount = Math.min(4.5, Math.max(0.7, speed * 0.45));
        const motion = { dx: dx / distance * amount, dy: dy / distance * amount };
        const previous = trails[trails.length - 1];
        if (previous && Math.hypot((x - previous.x) * portraitWidth, (y - previous.y) * portraitHeight) < 6) {
          previous.updated = now;
          previous.dx += (motion.dx - previous.dx) * 0.4;
          previous.dy += (motion.dy - previous.dy) * 0.4;
        } else {
          trails.push({ x, y, ...motion, updated: now });
          if (trails.length > trailCapacity) trails.shift();
        }
        resume();
      });
      frame.addEventListener("pointerleave", () => {
        if (drag) return;
        pointerInside = false;
        lastPointer = undefined;
        const now = performance.now();
        trails.forEach((point) => { point.updated = now; });
        resume();
      });
      canvas.addEventListener("webglcontextlost", (event) => {
        event.preventDefault();
        cancelAnimationFrame(animation);
        frame.classList.remove("has-portrait-warp");
      });
      const observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (!visible) {
          cancelAnimationFrame(animation);
          animation = undefined;
        } else resume();
      });
      observer.observe(frame);
      document.addEventListener("visibilitychange", resume);
      reducedMotion.addEventListener("change", resume);
      resume();
    } catch {
      canvas.remove();
      frame.classList.remove("has-portrait-warp");
    }
  };
  if (image.complete) start();
  else image.addEventListener("load", start, { once: true });
})();
