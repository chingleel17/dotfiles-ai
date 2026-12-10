// OpenCode 的 shell create.before 丟例外會中斷整個工具呼叫，agent 看不到原因就停下來。
// 改把指令換成「印出原因並以 exit 1 結束」，原因會成為工具輸出，agent 可自行改用其他指令。
// 原因以 base64 傳遞，bash、PowerShell、cmd 都不需處理引號跳脫。
export function deniedShellCommand(reason) {
  const encoded = Buffer.from(reason, 'utf8').toString('base64');
  return `node -e "console.error(Buffer.from('${encoded}','base64').toString());process.exit(1)"`;
}
