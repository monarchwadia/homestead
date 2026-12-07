// d~start(+dev_launch_banner, :dev.launch_banner)
function printLaunchBanner() {
  const esc = (code: number | string) => `\x1b[${code}m`;
  const reset = esc(0);

  const art = [
    "██╗  ██╗ ██████╗ ███╗   ███╗███████╗███████╗████████╗███████╗ █████╗ ██████╗ ",
    "██║  ██║██╔═══██╗████╗ ████║██╔════╝██╔════╝╚══██╔══╝██╔════╝██╔══██╗██╔══██╗",
    "███████║██║   ██║██╔████╔██║█████╗  ███████╗   ██║   █████╗  ███████║██║  ██║",
    "██╔══██║██║   ██║██║╚██╔╝██║██╔══╝  ╚════██║   ██║   ██╔══╝  ██╔══██║██║  ██║",
    "██║  ██║╚██████╔╝██║ ╚═╝ ██║███████╗███████║   ██║   ███████╗██║  ██║██████╔╝",
    "╚═╝  ╚═╝ ╚═════╝ ╚═╝     ╚═╝╚══════╝╚══════╝   ╚═╝   ╚══════╝╚═╝  ╚═╝╚═════╝ ",
  ];

  // Bright cyan shifting toward blue as the wordmark descends.
  const shades = [51, 45, 39, 33, 63, 99];

  const url = "http://localhost:6080";
  // OSC 8 makes the URL clickable in terminals that support it.
  const link = `\x1b]8;;${url}\x1b\\${esc("4")}${esc("38;5;222")}${url}${reset}\x1b]8;;\x1b\\`;

  console.log(
    [
      "",
      ...art.map((row, i) => `${esc("38;5;" + shades[i])}${row}${reset}`),
      "",
      `  ${esc("38;5;114")}🏡  Your homestead is up and running.${reset}`,
      "",
      `  ${esc("38;5;117")}Open the desktop in your browser ->${reset}  ${link}`,
      "",
      `  ${esc("2")}Tip: keep this process running while you use the app.${reset}`,
      "",
    ].join("\n")
  );
}
// d~end(+dev_launch_banner)

export { printLaunchBanner };
