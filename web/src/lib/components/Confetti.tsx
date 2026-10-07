/* @refresh reset */
import React from "react";
import { state, useComponent, textValue } from "$lib/reactivity";
import "./Confetti.css";
interface Piece {
  id: number;
  left: number;
  duration: number;
  delay: number;
  width: number;
  height: number;
  colorVar: string;
  rotateEnd: number;
  drift: number;
}
export type ConfettiHandle = {};
export default function Confetti(
  __incoming: Record<string, never> & {
    ref?: React.Ref<ConfettiHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    const PIECE_COUNT = 70;
    const COLOR_VARS = [
      "--accent-100",
      "--accent-400",
      "--accent-500",
      "--accent-600",
      "--accent-700",
    ];
    const pieces: Piece[] = Array.from({ length: PIECE_COUNT }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      duration: 2.6 + Math.random() * 2.2,
      delay: Math.random() * 0.7,
      width: 6 + Math.random() * 6,
      height: 10 + Math.random() * 8,
      colorVar: COLOR_VARS[Math.floor(Math.random() * COLOR_VARS.length)],
      rotateEnd: 360 + Math.random() * 360,
      drift: (Math.random() - 0.5) * 120,
    }));
    let visible = state(true);
    setTimeout(() => (visible.value = false), 5500);
    return {
      render: () => (
        <>
          {" "}
          {visible.value ? (
            <>
              {" "}
              <div
                className={[
                  "pointer-events-none fixed inset-0 z-50 overflow-hidden",
                  "rc-1rrpklb",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                {pieces.map((piece, __index) => (
                  <React.Fragment key={piece.id}>
                    {
                      <>
                        {" "}
                        <span
                          className={[
                            "confetti-piece absolute rounded-sm",
                            "rc-1rrpklb",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          style={
                            {
                              left: textValue(piece.left) + "%",
                              width: textValue(piece.width) + "px",
                              height: textValue(piece.height) + "px",
                              background:
                                "var(" + textValue(piece.colorVar) + ")",
                              animationDuration:
                                textValue(piece.duration) + "s",
                              animationDelay: textValue(piece.delay) + "s",
                              "--drift": textValue(piece.drift) + "px",
                              "--rotate-end":
                                textValue(piece.rotateEnd) + "deg",
                            } as React.CSSProperties
                          }
                        ></span>{" "}
                      </>
                    }
                  </React.Fragment>
                ))}{" "}
              </div>{" "}
            </>
          ) : null}{" "}
        </>
      ),
      exposed: {},
    };
  });
}
