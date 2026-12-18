'use client';

import React, { useEffect, useRef } from 'react';

interface ChromaHandPenProps {
  className?: string;
  onReady?: () => void;
}

/**
 * Renders the photographic hand holding the burgundy & rose-gold fountain pen
 * (native 864x1152, nib tip at 28.82% X / 21.70% Y) using a WebGL fragment shader
 * chroma-key pass with spill suppression and automatic 2D canvas fallback.
 */
export function ChromaHandPen({ className = '', onReady }: ChromaHandPenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onReadyRef = useRef(onReady);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let cancelled = false;
    let signalled = false;
    const signalReady = () => {
      if (!signalled && !cancelled) {
        signalled = true;
        onReadyRef.current?.();
      }
    };

    const run2DFallback = (img: HTMLImageElement) => {
      if (cancelled) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      try {
        const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = frame.data;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i] / 255;
          const g = d[i + 1] / 255;
          const b = d[i + 2] / 255;
          const maxRB = Math.max(r, b);
          const diff = g - maxRB;
          if (diff > 0.28) {
            d[i + 3] = 0;
          } else if (diff > 0.08) {
            const t = (diff - 0.08) / 0.2;
            const alpha = 1 - t * t * (3 - 2 * t);
            d[i + 1] = Math.round(Math.min(g, 0.96 * maxRB) * 255);
            d[i + 3] = Math.round(d[i + 3] * alpha);
          } else if (diff > 0.03) {
            d[i + 1] = Math.round(Math.min(g, 0.96 * maxRB) * 255);
          }
        }
        ctx.putImageData(frame, 0, 0);
      } catch {
        // Same-origin image will not taint; keep drawn frame cleanly if restricted
      }
      signalReady();
    };

    const drawWebGL = (img: HTMLImageElement): boolean => {
      try {
        const gl = canvas.getContext('webgl', {
          alpha: true,
          premultipliedAlpha: true,
          antialias: true,
        });
        if (!gl) return false;

        const vsSrc = `
          attribute vec2 a_pos;
          varying vec2 v_uv;
          void main() {
            v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
            gl_Position = vec4(a_pos, 0.0, 1.0);
          }
        `;

        const fsSrc = `
          precision mediump float;
          uniform sampler2D u_tex;
          varying vec2 v_uv;
          void main() {
            vec4 c = texture2D(u_tex, v_uv);
            float maxRB = max(c.r, c.b);
            float d = c.g - maxRB;
            float alpha = 1.0 - smoothstep(0.08, 0.28, d);
            float spill = smoothstep(0.03, 0.14, d);
            c.g = mix(c.g, 0.96 * maxRB, spill);
            gl_FragColor = vec4(c.rgb * alpha, alpha);
          }
        `;

        const compile = (type: number, src: string) => {
          const s = gl.createShader(type);
          if (!s) return null;
          gl.shaderSource(s, src);
          gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
          return s;
        };

        const vs = compile(gl.VERTEX_SHADER, vsSrc);
        const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
        const prog = gl.createProgram();
        if (!vs || !fs || !prog) return false;

        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
        gl.useProgram(prog);

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
          gl.STATIC_DRAW
        );
        const loc = gl.getAttribLocation(prog, 'a_pos');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);

        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        signalReady();
        return true;
      } catch {
        return false;
      }
    };

    const img = new window.Image();
    img.onload = () => {
      if (cancelled) return;
      if (!drawWebGL(img)) {
        run2DFallback(img);
      }
    };
    img.onerror = () => signalReady();
    img.src = '/images/ostrel-hand-pen.jpg';

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={864}
      height={1152}
      aria-hidden="true"
      className={className}
    />
  );
}
