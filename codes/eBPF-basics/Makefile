# Builds every example in this repository.
#   make          build everything
#   make check    verify the toolchain and headers are installed
#   make clean    remove build output

CLANG ?= clang
CXX   := clang++
CXXFLAGS ?= -O2 -Wall -std=c++20
ARCH  := $(shell uname -m)

# On Debian/Ubuntu, <asm/types.h> lives in a per-architecture directory that
# clang does not search when compiling with -target bpf. The flag is harmless
# on distributions where that directory does not exist.
BPF_CFLAGS := -O2 -g -target bpf -I/usr/include/$(ARCH)-linux-gnu

BPF_OBJS := $(patsubst %.c,%.o,$(wildcard */*.bpf.c))
MONITORS := $(patsubst %/main.cpp,%/monitor,$(wildcard */main.cpp))
TOOLS    := 08-runtime-config/filter 10-uprobe/demo

all: $(BPF_OBJS) $(MONITORS) $(TOOLS)

%.bpf.o: %.bpf.c
	$(CLANG) $(BPF_CFLAGS) -c $< -o $@

%/monitor: %/main.cpp
	$(CXX) $(CXXFLAGS) $< -o $@ -lbpf

08-runtime-config/filter: 08-runtime-config/filter.cpp
	$(CXX) $(CXXFLAGS) $< -o $@ -lbpf

# noinline in demo.c keeps add() as a distinct symbol for the uprobe to find.
10-uprobe/demo: 10-uprobe/demo.c
	$(CLANG) -O2 -g $< -o $@

check:
	@ok=1; \
	for t in $(CLANG) $(CXX) bpftool llvm-nm llvm-objdump llvm-readelf; do \
	  if command -v $$t >/dev/null 2>&1; then echo "found    $$t"; \
	  else echo "MISSING  $$t"; ok=0; fi; \
	done; \
	for h in bpf/bpf_helpers.h bpf/libbpf.h linux/bpf.h; do \
	  if echo "#include <$$h>" | $(CLANG) -E -x c - >/dev/null 2>&1; then echo "found    <$$h>"; \
	  else echo "MISSING  <$$h>"; ok=0; fi; \
	done; \
	if mount | grep -q 'type bpf '; then echo "found    bpffs mounted"; \
	else echo "MISSING  bpffs not mounted (sudo mount -t bpf bpf /sys/fs/bpf)"; ok=0; fi; \
	if command -v bpftool >/dev/null 2>&1; then bpftool version | head -1; fi; \
	echo "kernel   $$(uname -r)"; \
	[ $$ok = 1 ] && echo "All good." || echo "Some requirements are missing."

clean:
	rm -f */*.bpf.o */monitor 08-runtime-config/filter 10-uprobe/demo

.PHONY: all check clean
