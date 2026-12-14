# My Lambda functions, run locally by cargo-lambda's emulator (`cargo lambda watch`), as AWS Lambda would run them.
FROM rust:1-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends python3-pip \
 && rm -rf /var/lib/apt/lists/* \
 && pip3 install --break-system-packages --no-cache-dir cargo-lambda==1.9.2
WORKDIR /app

# Build the libraries first (slow, about 2 minutes), so a change to my code only rebuilds my code.
COPY Cargo.toml Cargo.lock ./
RUN mkdir -p src/bin && touch src/lib.rs \
 && for f in summary vehicles vehicle_trips trips trip tolls insights; do echo 'fn main() {}' > src/bin/$f.rs; done \
 && cargo build && rm -rf src

COPY src src
RUN touch src/lib.rs src/bin/*.rs && cargo build

EXPOSE 9000
# The routes (which path goes to which function) are in Cargo.toml.
CMD ["cargo", "lambda", "watch", "--invoke-address", "0.0.0.0", "--invoke-port", "9000"]
