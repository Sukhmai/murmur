package api

import (
	"context"
	"fmt"

	"connectrpc.com/connect"
	hellov1 "github.com/sukhmai/take/internal/gen/hello/v1"
	"github.com/sukhmai/take/internal/gen/hello/v1/hellov1connect"
)

type HelloHandler struct{}

var _ hellov1connect.HelloServiceHandler = (*HelloHandler)(nil)

func (h *HelloHandler) SayHello(ctx context.Context, req *connect.Request[hellov1.SayHelloRequest]) (*connect.Response[hellov1.SayHelloResponse], error) {
	return connect.NewResponse(&hellov1.SayHelloResponse{
		Message: fmt.Sprintf("Hello, %s!", req.Msg.Name),
	}), nil
}
