// Build from the repo root with LLVM-MinGW:
// i686-w64-mingw32-gcc -Os -s -municode -mwindows -Wl,--no-insert-timestamp tools/launcher/game.c -o src/engines/rm/game-launcher.exe
// The installer fills only this fixed UTF-16 data slot with a sibling file name.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <wchar.h>
static const volatile WCHAR target[260] = L"YAKUSHA_GAME_BASENAME_V1";
static WCHAR dir[32768], game[32768], cmd[32770];

static int fail(void) {
    MessageBoxW(NULL, L"无法启动游戏。请检查原版程序是否仍在同一目录，并用 Yakusha 重新安装翻译。", L"Yakusha", MB_ICONERROR);
    return 1;
}

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE previous, PWSTR args, int show) {
    WCHAR name[260];
    for (int i=0; i<260; i++) name[i]=target[i];
    if (name[259] || wcspbrk(name,L"/\\:<>\"|*?")) return fail();
    size_t n=wcslen(name);
    if (n<=4 || _wcsicmp(name+n-4,L".exe")) return fail();
    DWORD len=GetModuleFileNameW(NULL,dir,32768);
    if (!len || len>=32768) return fail();
    WCHAR *base=wcsrchr(dir,L'\\');
    if (!base || !_wcsicmp(base+1,name)) return fail();
    base[1]=0;
    if (wcslen(dir)+n>=32765) return fail();
    wcscpy(game,dir);
    wcscat(game,name);
    DWORD attr=GetFileAttributesW(game);
    if (attr==INVALID_FILE_ATTRIBUTES || (attr & (FILE_ATTRIBUTE_REPARSE_POINT|FILE_ATTRIBUTE_DIRECTORY))) return fail();
    wcscpy(cmd,L"\"");
    wcscat(cmd,game);
    wcscat(cmd,L"\"");
    SetEnvironmentVariableW(L"DEEPSEEK_API_KEY",NULL);
    SetEnvironmentVariableW(L"OPENAI_API_KEY",NULL);
    SetEnvironmentVariableW(L"YAKUSHA_API_KEY",NULL);
    SetEnvironmentVariableW(L"YAKUSHA_OCR_API_KEY",NULL);
    if (!SetEnvironmentVariableW(L"YAKUSHA_GAME_LANGUAGE",L"zh")) return fail();
    STARTUPINFOW startup={0};
    PROCESS_INFORMATION child={0};
    startup.cb=sizeof(startup);
    if (!CreateProcessW(game,cmd,NULL,NULL,FALSE,0,NULL,dir,&startup,&child)) return fail();
    CloseHandle(child.hThread);
    CloseHandle(child.hProcess);
    return 0;
}
