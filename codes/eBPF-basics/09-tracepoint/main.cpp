#include <bpf/bpf.h>
#include <bpf/libbpf.h>
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static void cleanup(struct bpf_object *obj, struct bpf_link *link)
{
    if (link)
        bpf_link__destroy(link);
    if (obj)
        bpf_object__close(obj);
}

int main(int argc, char **argv)
{
    if (argc != 2) {
        fprintf(stderr, "Usage: %s <pid>\n", argv[0]);
        return 1;
    }

    char *end = nullptr;
    unsigned long parsed = strtoul(argv[1], &end, 10);

    if (*argv[1] == '\0' || *end != '\0' || parsed == 0 ||
        parsed > 0xffffffffUL) {
        fprintf(stderr, "Invalid PID: %s\n", argv[1]);
        return 1;
    }

    __u32 target_pid = (__u32)parsed;
    __u32 key = 0;

    struct bpf_object *obj = bpf_object__open_file("open.bpf.o", nullptr);

    if (!obj) {
        fprintf(stderr, "Failed to open BPF object: %s\n", strerror(errno));
        return 1;
    }

    int err = bpf_object__load(obj);

    if (err) {
        fprintf(stderr, "Failed to load BPF object: %s\n", strerror(-err));
        cleanup(obj, nullptr);
        return 1;
    }

    int target_fd = bpf_object__find_map_fd_by_name(obj, "target_pid");

    if (target_fd < 0) {
        fprintf(stderr, "Map 'target_pid' not found: %s\n",
                strerror(errno));
        cleanup(obj, nullptr);
        return 1;
    }

    int count_fd = bpf_object__find_map_fd_by_name(obj, "open_count");

    if (count_fd < 0) {
        fprintf(stderr, "Map 'open_count' not found: %s\n",
                strerror(errno));
        cleanup(obj, nullptr);
        return 1;
    }

    if (bpf_map_update_elem(target_fd, &key, &target_pid, BPF_ANY)) {
        perror("bpf_map_update_elem");
        cleanup(obj, nullptr);
        return 1;
    }

    struct bpf_program *prog =
        bpf_object__find_program_by_name(obj, "handle_open");

    if (!prog) {
        fprintf(stderr, "Program 'handle_open' not found: %s\n",
                strerror(errno));
        cleanup(obj, nullptr);
        return 1;
    }

    struct bpf_link *link =
        bpf_program__attach_tracepoint(prog, "syscalls", "sys_enter_openat");

    if (!link) {
        fprintf(stderr, "Failed to attach tracepoint: %s\n",
                strerror(errno));
        cleanup(obj, nullptr);
        return 1;
    }

    while (1) {
        sleep(1);

        __u64 count;

        if (bpf_map_lookup_elem(count_fd, &key, &count)) {
            perror("bpf_map_lookup_elem");
            cleanup(obj, link);
            return 1;
        }

        printf("PID %u: %llu openat() attempts\n",
               target_pid, (unsigned long long)count);
    }
}
