export const API_BASE_URL =
  window.location.protocol === "file:"
    ? "http://127.0.0.1:8000/api/v1"
    : "/api/v1";

export const POLL_INTERVAL_MS = 1000;
export const POLL_TIMEOUT_MS = 30000;

export const LANGUAGES = {
  python: {
    id: "python",
    label: "Python 3",
    aceMode: "ace/mode/python",
    template: `import sys


def solve():
    data = sys.stdin.read().split()
    if not data:
        return
    # Write your solution here


if __name__ == "__main__":
    solve()
`,
  },
  cpp: {
    id: "cpp",
    label: "C++ (g++)",
    aceMode: "ace/mode/c_cpp",
    template: `#include <iostream>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    // Write your solution here
    return 0;
}
`,
  },
  java: {
    id: "java",
    label: "Java (Main)",
    aceMode: "ace/mode/java",
    template: `import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        // Write your solution here
    }
}
`,
  },
};

export const VERDICT_META = {
  ACCEPTED: { label: "Accepted", variant: "success" },
  WRONG_ANSWER: { label: "Wrong Answer", variant: "danger" },
  TIME_LIMIT_EXCEEDED: { label: "Time Limit Exceeded", variant: "orange" },
  MEMORY_LIMIT_EXCEEDED: { label: "Memory Limit Exceeded", variant: "orange" },
  RUNTIME_ERROR: { label: "Runtime Error", variant: "danger" },
  COMPILATION_ERROR: { label: "Compilation Error", variant: "danger" },
  INTERNAL_ERROR: { label: "Internal Error", variant: "neutral" },
};
