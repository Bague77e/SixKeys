"""Normalize only default Finder icon positions in a newly built HFS+ catalog.

makehybrid sets (-1, -1) on every child. macOS exposes that placeholder
as a FinderInfo xattr. Strict nested code signing requires a clean bundle.
Never run on a device, an installed application, or a compressed image.
"""
import mmap
import os
import stat
import struct
import sys

def require(ok):
    if not ok:
        raise ValueError("Unexpected HFS+ layout. Rebuild using an ordinary mounted staging disk.")

def normalize(data):
    def word(i):
        return struct.unpack_from(">H", data, i)[0]
    def long(i):
        return struct.unpack_from(">I", data, i)[0]
    require(data[512:514] == b"PM" and long(516) < 64)
    partitions = [i*512 for i in range(1, long(516)+1)
                  if data[i*512+48:i*512+58] == b"Apple_HFS\0"]
    require(len(partitions) == 1)
    part = partitions[0]
    start = long(part+8)*512
    end = start + long(part+12)*512
    header = start + 1024
    require(data[header:header+4] == b"H+\x00\x04" and end <= len(data))
    block = long(header+40)
    catalog = header + 272
    base = start + long(catalog+16)*block
    limit = base + long(catalog+20)*block
    require(long(catalog+20) == long(catalog+12) and start < base < limit <= end)
    size = word(base+32)
    require(size in (4096, 8192, 16384, 32768))
    leaf = long(base+24)
    seen, edits = set(), []
    while leaf:
        node = base + leaf*size
        require(node+size <= limit and leaf not in seen and data[node+8] == 255)
        seen.add(leaf)
        count = word(node+10)
        for number in range(count):
            key = node + word(node+size-2*(number+1))
            record = key + 2 + word(key)
            finish = node + word(node+size-2*(number+2))
            require(node+14 <= key < record < finish <= node+size)
            if word(record) not in (1, 2):
                continue
            require(record+80 <= finish)
            info = record + 48
            if data[info:info+32] == bytes(10) + b'\xff'*4 + bytes(18):
                edits.append(info+10)
        leaf = long(node)
    for position in edits:
        data[position:position+4] = bytes(4)
    print("Normalized", len(edits), "default HFS+ icon positions")

if __name__ == "__main__":
    path = sys.argv[1]
    require(stat.S_ISREG(os.lstat(path).st_mode) and os.path.basename(path) == "disk.dmg")
    with open(path,"r+b") as handle, mmap.mmap(handle.fileno(),0) as data:
        normalize(data)
