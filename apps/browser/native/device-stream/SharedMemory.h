#include <sys/mman.h>
#include <fcntl.h>

// Swift cannot call the variadic shm_open directly.
static inline int createPreviewMemory(const char *name) {
    return shm_open(name, O_CREAT | O_EXCL | O_RDWR, 0600);
}
