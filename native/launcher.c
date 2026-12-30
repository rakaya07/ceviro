// Explorer starts this once per selected file. Every instance writes a job file;
// only one of them (the mutex owner) waits for the burst to end and starts the app.
#include <windows.h>
#include <shlobj.h>
#include <wchar.h>

static wchar_t dir[MAX_PATH];

static int countJobs(void) {
  wchar_t pat[MAX_PATH + 16]; WIN32_FIND_DATAW fd; int n = 0;
  swprintf(pat, MAX_PATH + 16, L"%ls\\*.job", dir);
  HANDLE h = FindFirstFileW(pat, &fd);
  if (h == INVALID_HANDLE_VALUE) return 0;
  do n++; while (FindNextFileW(h, &fd));
  FindClose(h);
  return n;
}

int WINAPI wWinMain(HINSTANCE a, HINSTANCE b, PWSTR c, int d) {
  int argc; wchar_t **argv = CommandLineToArgvW(GetCommandLineW(), &argc);
  if (!argv || argc < 3) return 1;
  wchar_t base[MAX_PATH];
  if (FAILED(SHGetFolderPathW(NULL, CSIDL_APPDATA, NULL, 0, base))) return 1;
  swprintf(dir, MAX_PATH, L"%ls\\Cevirio", base); CreateDirectoryW(dir, NULL);
  swprintf(dir, MAX_PATH, L"%ls\\Cevirio\\queue", base); CreateDirectoryW(dir, NULL);

  static wchar_t text[33000]; static char utf8[100000];
  swprintf(text, 33000, L"%ls\n%ls", argv[1], argv[2]);
  int len = WideCharToMultiByte(CP_UTF8, 0, text, -1, utf8, sizeof utf8, NULL, NULL) - 1;
  if (len <= 0) return 1;
  wchar_t tmp[MAX_PATH + 64], job[MAX_PATH + 64];
  swprintf(tmp, MAX_PATH + 64, L"%ls\\%llu-%lu.tmp", dir, GetTickCount64(), GetCurrentProcessId());
  wcscpy(job, tmp); wcscpy(job + wcslen(job) - 4, L".job");
  HANDLE f = CreateFileW(tmp, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, 0, NULL);
  if (f == INVALID_HANDLE_VALUE) return 1;
  DWORD w; WriteFile(f, utf8, len, &w, NULL); CloseHandle(f);
  MoveFileW(tmp, job);

  HANDLE m = CreateMutexW(NULL, FALSE, L"Local\\CevirioLauncher");
  DWORD r = WaitForSingleObject(m, 0);
  if (r != WAIT_OBJECT_0 && r != WAIT_ABANDONED) return 0;
  int last = -1, quiet = 0;
  while (quiet < 4) { // 600 ms without a new job
    int n = countJobs();
    if (n == last) quiet++; else { quiet = 0; last = n; }
    Sleep(150);
  }
  ReleaseMutex(m);

  wchar_t exe[MAX_PATH], cmd[MAX_PATH + 32];
  GetModuleFileNameW(NULL, exe, MAX_PATH);
  // <install>\resources\launcher.exe -> <install>\Cevirio.exe
  *wcsrchr(exe, L'\\') = 0; *wcsrchr(exe, L'\\') = 0; wcscat(exe, L"\\Cevirio.exe");
  swprintf(cmd, MAX_PATH + 32, L"\"%ls\" --queue", exe);
  STARTUPINFOW si = { sizeof si }; PROCESS_INFORMATION pi;
  if (!CreateProcessW(exe, cmd, NULL, NULL, FALSE, 0, NULL, NULL, &si, &pi)) return 1;
  AllowSetForegroundWindow(pi.dwProcessId);
  return 0;
}
