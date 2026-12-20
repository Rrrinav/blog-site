#include <bpf/bpf.h>
#include <chrono>
#include <stdio.h>
#include <unistd.h>

int main(void)
{
    int map_fd = bpf_obj_get("/sys/fs/bpf/monitor_maps/packet_count");

    if (map_fd < 0) {
        perror("bpf_obj_get");
        return 1;
    }

    __u32 key = 0;
    __u64 previous_count;
    __u64 current_count;

    if (bpf_map_lookup_elem(map_fd, &key, &previous_count)) {
        perror("bpf_map_lookup_elem");
        close(map_fd);
        return 1;
    }

    auto previous_time = std::chrono::steady_clock::now();

    while (1) {
        sleep(1);

        if (bpf_map_lookup_elem(map_fd, &key, &current_count)) {
            perror("bpf_map_lookup_elem");
            close(map_fd);
            return 1;
        }

        auto current_time = std::chrono::steady_clock::now();

        std::chrono::duration<double> elapsed = current_time - previous_time;
        __u64 packets = current_count - previous_count;

        printf("Packets/sec: %.2f\n", (double)packets / elapsed.count());

        previous_count = current_count;
        previous_time = current_time;
    }
}
