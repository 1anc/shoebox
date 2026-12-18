/**
 * Design system rule for CSS (architecture pattern 7): outside tokens.css,
 * colours, sizes, spacing, radii, shadows and timings must be var(--token).
 */
export default {
  plugins: ["stylelint-declaration-strict-value"],
  ignoreFiles: ["src/styles/tokens.css"],
  rules: {
    "scale-unlimited/declaration-strict-value": [
      [
        "/color$/",
        "fill",
        "stroke",
        "background",
        "font",
        "font-size",
        "font-weight",
        "line-height",
        "letter-spacing",
        "/^margin/",
        "/^padding/",
        "gap",
        "border-radius",
        "box-shadow",
        "stroke-width",
        "transition-duration",
      ],
      {
        ignoreValues: [
          "currentColor",
          "transparent",
          "inherit",
          "none",
          "0",
          "auto",
          "initial",
          "unset",
        ],
        ignoreFunctions: false,
      },
    ],
  },
};
